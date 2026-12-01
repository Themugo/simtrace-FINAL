'use client';

import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Bell, Bluetooth, CheckCircle2, ChevronRight, Clock, Lock, MapPin, Radar, ShieldCheck, ShieldOff, Smartphone } from 'lucide-react';
import { useAuth } from '../../../lib/auth';
import { api } from '../../../lib/api';
import PersonalAccountNav from '../../../components/PersonalAccountNav';
import type { MapArea } from '../../../components/recovery/RecoveryMap';

const RecoveryMap = lazy(() => import('../../../components/recovery/RecoveryMap'));

/* ── API shapes (canonical recovery-network and location APIs) ─────────────────────────── */
type Protection = { status: string; installationBound: boolean; consentVersion: string; consentGivenAt: string; consentWithdrawnAt: string | null; ownerVerification: string; notificationPreference: 'all_sightings' | 'corroborated_only' } | null;
type ActiveCase = { id: string; caseReference: string; status: string; networkSearchEnabled: boolean; legalHold?: { active?: boolean } | boolean | null } | null;
type DeviceEntry = {
  device: { id: string; make?: string; model?: string; name?: string; status?: string; ownershipVerified: boolean };
  protection: Protection;
  beacon: { keyVersion: number; issuedAt: string; expiresAt: string; rotationPeriodSeconds: number } | null;
  activeCase: ActiveCase;
};
type Consent = { consentVersion: string; protection: string[]; scanning: string[] };
type Sighting = {
  id: string; sourceLabel: string; state: 'candidate' | 'corroborated'; confidence: number; firstObservedAt: string; lastObservedAt: string;
  detections: number; corroborated: boolean; locationBasis: string;
  approximateArea: { latitude: number; longitude: number; uncertaintyM: number; label: string } | null; legalHold: boolean;
};
type SightingsResponse = { case: { id: string; caseReference: string; status: string; active: boolean; networkSearchEnabled: boolean }; sightings: Sighting[]; notice: string };
type LastKnown = { location: { latitude: number; longitude: number; accuracyM?: number; source?: string; capturedAt: string; integrityStatus?: string } | null; state: string } | null;
type Installation = { installationId: string; deviceId?: string | null; status: string; platform?: string };
type Scanner = { scannerId: string; platform?: string; status: string; consent: { version: string; givenAt: string; backgroundScanning: boolean; withdrawnAt: string | null }; capability?: { backgroundScan?: string }; expiresAt?: string };

/* ── Pure helpers (unit-tested) ───────────────────────────────────────────────────────── */
export function confidenceLabel(sighting: Pick<Sighting, 'state' | 'confidence'>): { label: string; tone: 'amber' | 'blue' } {
  if (sighting.state === 'corroborated') return { label: 'Corroborated by independent participants', tone: 'blue' };
  return { label: sighting.confidence >= 0.5 ? 'Single participant · moderate confidence' : 'Single participant · low confidence', tone: 'amber' };
}

export function protectionLabel(entry: Pick<DeviceEntry, 'protection' | 'device'>): { label: string; tone: 'teal' | 'slate' | 'amber' } {
  if (!entry.device.ownershipVerified) return { label: 'Ownership not verified', tone: 'amber' };
  if (entry.protection?.status === 'active') return { label: 'Recovery network protection on', tone: 'teal' };
  if (entry.protection?.status === 'withdrawn') return { label: 'Protection withdrawn', tone: 'slate' };
  return { label: 'Not protected by the recovery network', tone: 'slate' };
}

export function caseLegalHold(activeCase: ActiveCase): boolean {
  if (!activeCase?.legalHold) return false;
  return typeof activeCase.legalHold === 'boolean' ? activeCase.legalHold : Boolean(activeCase.legalHold.active);
}

export function buildMapAreas(sightings: Sighting[], lastKnown: LastKnown): MapArea[] {
  const areas: MapArea[] = [];
  if (lastKnown?.location) {
    areas.push({
      id: 'device-reported', latitude: lastKnown.location.latitude, longitude: lastKnown.location.longitude,
      radiusM: lastKnown.location.accuracyM ?? 100, kind: 'device_reported',
      label: `Reported by your device ${relativeTime(lastKnown.location.capturedAt)} · accuracy ±${Math.round(lastKnown.location.accuracyM ?? 100)} m`,
    });
  }
  for (const s of sightings) {
    if (!s.approximateArea) continue;
    areas.push({
      id: s.id, latitude: s.approximateArea.latitude, longitude: s.approximateArea.longitude, radiusM: s.approximateArea.uncertaintyM,
      kind: s.corroborated ? 'sighting_corroborated' : 'sighting',
      label: `${s.approximateArea.label} · ${relativeTime(s.lastObservedAt)} · ±${Math.round(s.approximateArea.uncertaintyM)} m`,
    });
  }
  return areas;
}

export function relativeTime(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
}

/* ── Page ─────────────────────────────────────────────────────────────────────────────── */
export default function OwnerRecoveryCentrePage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [entries, setEntries] = useState<DeviceEntry[]>([]);
  const [consent, setConsent] = useState<Consent | null>(null);
  const [installations, setInstallations] = useState<Installation[]>([]);
  const [scanners, setScanners] = useState<Scanner[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sightings, setSightings] = useState<SightingsResponse | null>(null);
  const [lastKnown, setLastKnown] = useState<LastKnown>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [consentOpenFor, setConsentOpenFor] = useState<string | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);

  const load = useCallback(async () => {
    setError('');
    const [overview, consentText, installs, mine] = await Promise.allSettled([
      api.get('/api/recovery-network/devices'),
      api.get('/api/recovery-network/consent'),
      api.get('/api/enrollment/installations'),
      api.get('/api/recovery-network/scanners/mine'),
    ]);
    if (overview.status === 'fulfilled') {
      const list: DeviceEntry[] = Array.isArray(overview.value?.devices) ? overview.value.devices : [];
      setEntries(list);
      setSelectedId((current) => current ?? (list.find((e) => e.activeCase)?.device.id ?? list[0]?.device.id ?? null));
    } else setError('Your recovery overview is temporarily unavailable. Your devices and reports have not been changed.');
    if (consentText.status === 'fulfilled') setConsent(consentText.value);
    if (installs.status === 'fulfilled') setInstallations(Array.isArray(installs.value) ? installs.value : []);
    if (mine.status === 'fulfilled') setScanners(Array.isArray(mine.value?.scanners) ? mine.value.scanners : []);
  }, []);

  // Keyed on the account id (not the user/router objects) so a re-render never reloads the page.
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!authLoading && !userId) { router.replace('/login'); return; }
    if (!userId) return;
    let alive = true;
    (async () => { setLoading(true); await load(); if (alive) setLoading(false); })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, authLoading, load]);

  const selected = useMemo(() => entries.find((e) => e.device.id === selectedId) ?? null, [entries, selectedId]);

  useEffect(() => {
    if (!selected) { setSightings(null); setLastKnown(null); return; }
    let alive = true;
    (async () => {
      setDetailLoading(true);
      const [s, l] = await Promise.allSettled([
        selected.activeCase ? api.get(`/api/recovery-network/cases/${selected.activeCase.id}/sightings`) : Promise.resolve(null),
        api.get(`/api/location/devices/${selected.device.id}/last-known`),
      ]);
      if (!alive) return;
      setSightings(s.status === 'fulfilled' ? s.value : null);
      setLastKnown(l.status === 'fulfilled' ? l.value : null);
      setDetailLoading(false);
    })();
    return () => { alive = false; };
  }, [selected]);

  const boundInstallation = (deviceId: string) => installations.find((i) => i.deviceId === deviceId && i.status === 'active') ?? null;

  async function enableProtection(entry: DeviceEntry, preference?: 'all_sightings' | 'corroborated_only') {
    const installation = boundInstallation(entry.device.id);
    if (!consent || !installation) return;
    setBusy(true); setNotice('');
    try {
      await api.put(`/api/recovery-network/devices/${entry.device.id}/protection`, {
        consent: true, consentVersion: consent.consentVersion, installationId: installation.installationId,
        ...(preference ? { notificationPreference: preference } : {}),
      });
      setNotice(preference ? 'Notification preference saved.' : 'Recovery network protection is on for this device.');
      setConsentOpenFor(null); setConsentChecked(false);
      await load();
    } catch (e: any) { setNotice(e?.message || 'Protection could not be changed. Nothing was modified.'); }
    finally { setBusy(false); }
  }

  async function withdrawProtection(entry: DeviceEntry) {
    setBusy(true); setNotice('');
    try {
      await api.post(`/api/recovery-network/devices/${entry.device.id}/protection/withdraw`, { reason: 'owner_withdrew_consent' });
      setNotice('Protection withdrawn. Beacons from this device no longer resolve to you.');
      await load();
    } catch (e: any) { setNotice(e?.message || 'Protection could not be withdrawn. Please try again.'); }
    finally { setBusy(false); }
  }

  async function withdrawScanner(scanner: Scanner) {
    setBusy(true); setNotice('');
    try {
      await api.post(`/api/recovery-network/scanners/${scanner.scannerId}/withdraw`, {});
      setNotice('This phone no longer participates in recovery scanning.');
      await load();
    } catch (e: any) { setNotice(e?.message || 'Participation could not be withdrawn. Please try again.'); }
    finally { setBusy(false); }
  }

  if (authLoading || loading) return <main className="rc-shell"><PersonalAccountNav /><div className="rc-loading">Loading your recovery centre…</div><Styles /></main>;

  const mapAreas = buildMapAreas(sightings?.sightings ?? [], lastKnown);
  const liveScanners = scanners.filter((s) => s.status === 'active' || s.status === 'suspended');

  return <main className="rc-shell">
    <PersonalAccountNav />
    <header className="rc-head">
      <div>
        <p className="rc-kicker">Recovery centre</p>
        <h1>Protect and recover your devices</h1>
        <p className="rc-lede">Turn on recovery-network protection before a device goes missing. If it is lost or stolen, report it, and participating SIMTRACE phones can detect its rotating Bluetooth beacon. Detection is never guaranteed.</p>
      </div>
      <Link className="rc-btn rc-btn-primary" href="/recovery"><AlertTriangle size={16}/> Report a lost or stolen device</Link>
    </header>

    {error && <div className="rc-alert" role="alert">{error}</div>}
    {notice && <div className="rc-notice" role="status">{notice}</div>}

    {!entries.length && !error ? <section className="rc-empty"><Smartphone size={20}/><p><strong>No devices yet.</strong> Register a device and verify ownership to protect it.</p><Link href="/devices">Register a device <ChevronRight size={13}/></Link></section> : null}

    <div className="rc-grid">
      <section aria-label="Your devices" className="rc-device-list">
        {entries.map((entry) => {
          const p = protectionLabel(entry);
          return <button key={entry.device.id} type="button" className={`rc-device ${entry.device.id === selectedId ? 'is-selected' : ''}`} onClick={() => setSelectedId(entry.device.id)} aria-pressed={entry.device.id === selectedId}>
            <span className="rc-device-name">{entry.device.name || [entry.device.make, entry.device.model].filter(Boolean).join(' ') || 'Device'}</span>
            <span className={`rc-chip rc-${p.tone}`}>{p.label}</span>
            {entry.activeCase && <span className="rc-chip rc-red">Reported {entry.activeCase.status.replace(/_/g, ' ')}</span>}
          </button>;
        })}
      </section>

      {selected && <section className="rc-detail" aria-label="Device recovery status">
        <div className="rc-card">
          <h2><ShieldCheck size={17}/> Protection</h2>
          {renderProtection(selected)}
        </div>

        <div className="rc-card">
          <h2><AlertTriangle size={17}/> Lost or stolen report</h2>
          {selected.activeCase ? <dl className="rc-facts">
            <div><dt>Case</dt><dd>{selected.activeCase.caseReference}</dd></div>
            <div><dt>Status</dt><dd>{selected.activeCase.status.replace(/_/g, ' ')}</dd></div>
            <div><dt>Network search</dt><dd>{selected.activeCase.networkSearchEnabled ? 'Active — beacons from this device resolve to this case' : 'Off — turn on protection to let the network search'}</dd></div>
            {caseLegalHold(selected.activeCase) && <div><dt>Evidence</dt><dd><Lock size={12}/> Preserved under legal hold</dd></div>}
          </dl> : <p className="rc-muted">No active report. If this device goes missing, <Link href="/recovery">report it</Link> to start a recovery case.</p>}
        </div>

        <div className="rc-card">
          <h2><MapPin size={17}/> Recovery map</h2>
          {detailLoading ? <p className="rc-muted">Loading locations…</p> : mapAreas.length ? <>
            <Suspense fallback={<p className="rc-muted">Loading map…</p>}><RecoveryMap areas={mapAreas} /></Suspense>
            <ul className="rc-legend">
              <li><span className="rc-swatch rc-sw-green"/> Reported by your device (consented location sharing)</li>
              <li><span className="rc-swatch rc-sw-blue"/> Corroborated sighting area</li>
              <li><span className="rc-swatch rc-sw-amber"/> Single-participant sighting area</li>
            </ul>
          </> : <p className="rc-muted">No location to show. Your device has not shared a location with you, and there are no network sightings for an active report.</p>}
          {lastKnown?.location ? <p className="rc-small"><Smartphone size={12}/> Last reported by the device {relativeTime(lastKnown.location.capturedAt)}, accuracy ±{Math.round(lastKnown.location.accuracyM ?? 0)} m{lastKnown.location.integrityStatus ? `, integrity: ${lastKnown.location.integrityStatus}` : ''}.</p>
            : <p className="rc-small">Device-reported location: unavailable. It requires location sharing consent on the device, and the device must be online with location permission.</p>}
        </div>

        <div className="rc-card">
          <h2><Radar size={17}/> Network sightings</h2>
          {!selected.activeCase ? <p className="rc-muted">Sightings are collected only while the device has an active lost or stolen report.</p>
            : !sightings ? <p className="rc-muted">Sightings are unavailable right now.</p>
            : !sightings.sightings.length ? <p className="rc-muted">No sightings yet. Participants must be near the device with Bluetooth on, and many phones limit background scanning.</p>
            : <ol className="rc-timeline">{sightings.sightings.map((s) => {
              const c = confidenceLabel(s);
              return <li key={s.id}>
                <div className="rc-tl-head"><Clock size={12}/> {relativeTime(s.lastObservedAt)} <span className={`rc-chip rc-${c.tone}`}>{c.label}</span>{s.legalHold && <span className="rc-chip rc-slate"><Lock size={10}/> Legal hold</span>}</div>
                <p>{s.sourceLabel}. {s.detections} detection{s.detections === 1 ? '' : 's'} between {new Date(s.firstObservedAt).toLocaleString()} and {new Date(s.lastObservedAt).toLocaleString()}.</p>
                <p className="rc-small">{s.approximateArea ? `${s.approximateArea.label} (±${Math.round(s.approximateArea.uncertaintyM)} m).` : 'The participating phone did not share a position for this detection.'}</p>
              </li>;
            })}</ol>}
          {sightings?.notice && <p className="rc-small rc-notice-inline">{sightings.notice}</p>}
          <p className="rc-small"><Lock size={12}/> Participants who detected your device are never identified to you, and you are never identified to them.</p>
        </div>

        <div className="rc-card">
          <h2><Bell size={17}/> Notifications</h2>
          {selected.protection?.status === 'active' ? <fieldset className="rc-radio" disabled={busy}>
            <legend className="rc-muted">Tell me about</legend>
            {(['all_sightings', 'corroborated_only'] as const).map((pref) => <label key={pref}>
              <input type="radio" name="pref" checked={selected.protection?.notificationPreference === pref} onChange={() => enableProtection(selected, pref)} />
              {pref === 'all_sightings' ? 'Every new sighting area (more alerts, lower confidence)' : 'Only corroborated sightings (fewer, stronger alerts)'}
            </label>)}
          </fieldset> : <p className="rc-muted">Turn on protection to receive sighting alerts.</p>}
          <Link className="rc-link" href="/alerts">Open all notifications <ChevronRight size={13}/></Link>
        </div>
      </section>}
    </div>

    <section className="rc-card rc-wide" aria-label="Consent and privacy">
      <h2><Bluetooth size={17}/> Consent and privacy</h2>
      <p className="rc-muted">Your phones that help find other people's devices. Participation is voluntary and you can stop at any time.</p>
      {liveScanners.length ? <ul className="rc-scanners">{liveScanners.map((s) => <li key={s.scannerId}>
        <span><strong>{s.platform === 'ios' ? 'iPhone' : s.platform === 'android' ? 'Android phone' : 'Phone'}</strong> · {s.status === 'suspended' ? 'suspended by SIMTRACE review' : 'participating'} · background scanning {s.consent.backgroundScanning ? (s.capability?.backgroundScan === 'supported' ? 'on' : 'requested (limited by the phone)') : 'off'}</span>
        <button type="button" className="rc-btn rc-btn-ghost" disabled={busy} onClick={() => withdrawScanner(s)}>Stop participating</button>
      </li>)}</ul> : <p className="rc-small">None of your phones currently participate. You can opt in from the SIMTRACE app's Recovery network settings.</p>}
      {consent && <details className="rc-details"><summary>What participating phones share</summary><ul>{consent.scanning.map((line) => <li key={line}>{line}</li>)}</ul></details>}
    </section>

    <p className="rc-footnote"><CheckCircle2 size={13}/> SIMTRACE does not publish sightings, identifiers or locations. Report a theft to the police too. Do not try to recover a device yourself; share case details with the authorities.</p>
    <Styles />
  </main>;

  function renderProtection(entry: DeviceEntry) {
    const p = protectionLabel(entry);
    const installation = boundInstallation(entry.device.id);
    if (!entry.device.ownershipVerified) return <p className="rc-muted">Verify ownership of this device before it can be protected. <Link href="/devices">Go to devices</Link></p>;
    if (entry.protection?.status === 'active') return <>
      <p><span className={`rc-chip rc-${p.tone}`}>{p.label}</span></p>
      <p className="rc-small">Consent version {entry.protection.consentVersion}, given {new Date(entry.protection.consentGivenAt).toLocaleDateString()}. {entry.beacon ? `Beacon key v${entry.beacon.keyVersion} rotates every ${Math.round(entry.beacon.rotationPeriodSeconds / 60)} minutes and expires ${new Date(entry.beacon.expiresAt).toLocaleDateString()}.` : 'The device has not yet collected its beacon key. Open the SIMTRACE app on it while online.'}</p>
      <button type="button" className="rc-btn rc-btn-ghost" disabled={busy} onClick={() => withdrawProtection(entry)}><ShieldOff size={14}/> Withdraw protection</button>
    </>;
    if (!installation) return <p className="rc-muted">Install the SIMTRACE app on this device and complete device enrollment. Only the device's own app can advertise its recovery beacon.</p>;
    if (consentOpenFor !== entry.device.id) return <>
      <p><span className={`rc-chip rc-${p.tone}`}>{p.label}</span></p>
      <button type="button" className="rc-btn rc-btn-primary" onClick={() => { setConsentOpenFor(entry.device.id); setConsentChecked(false); }}><ShieldCheck size={14}/> Turn on protection</button>
    </>;
    return <div className="rc-consent" role="group" aria-label="Recovery network consent">
      <p><strong>Before you turn on protection</strong></p>
      <ul>{(consent?.protection ?? []).map((line) => <li key={line}>{line}</li>)}</ul>
      <label className="rc-check"><input type="checkbox" checked={consentChecked} onChange={(e) => setConsentChecked(e.target.checked)} /> I understand and agree (consent version {consent?.consentVersion ?? '…'})</label>
      <div className="rc-actions">
        <button type="button" className="rc-btn rc-btn-primary" disabled={!consentChecked || busy || !consent} onClick={() => enableProtection(entry)}>Agree and turn on</button>
        <button type="button" className="rc-btn rc-btn-ghost" onClick={() => setConsentOpenFor(null)}>Cancel</button>
      </div>
    </div>;
  }
}

function Styles() {
  return <style>{`
    .rc-shell{--rc-ink:#071A35;--rc-muted:#6c7d90;--rc-line:#e4ebf1;max-width:1240px;margin:0 auto;padding:28px clamp(16px,3vw,34px) 54px;color:var(--rc-ink)}
    .rc-loading{padding:40px 0;color:var(--rc-muted)}
    .rc-head{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;flex-wrap:wrap;margin:18px 0 20px}
    .rc-kicker{font-size:11px;text-transform:uppercase;letter-spacing:.16em;color:#0866E8;font-weight:800;margin:0}
    .rc-head h1{font-size:clamp(26px,3.6vw,36px);letter-spacing:-.04em;margin:8px 0}
    .rc-lede{max-width:720px;color:#4a5d72;font-size:14px;line-height:1.55;margin:0}
    .rc-btn{display:inline-flex;align-items:center;gap:7px;border-radius:11px;padding:10px 14px;font-weight:800;font-size:13px;border:1px solid transparent;cursor:pointer;text-decoration:none}
    .rc-btn:disabled{opacity:.55;cursor:not-allowed}
    .rc-btn-primary{background:#0866E8;color:#fff}.rc-btn-ghost{background:#fff;color:#243b50;border-color:var(--rc-line)}
    .rc-alert{padding:12px 14px;border-radius:12px;background:#fff4f2;color:#9b2c1f;border:1px solid #f7d2cb;margin-bottom:14px}
    .rc-notice{padding:12px 14px;border-radius:12px;background:#eef6ff;color:#0b4a9e;border:1px solid #cfe3ff;margin-bottom:14px}
    .rc-empty{display:flex;gap:12px;align-items:center;padding:18px;border:1px dashed var(--rc-line);border-radius:16px;color:#4a5d72}
    .rc-grid{display:grid;grid-template-columns:minmax(220px,.6fr) minmax(0,1.8fr);gap:14px;align-items:start}
    @media (max-width:860px){.rc-grid{grid-template-columns:1fr}}
    .rc-device-list{display:flex;flex-direction:column;gap:8px}
    .rc-device{display:flex;flex-direction:column;align-items:flex-start;gap:6px;text-align:left;padding:14px;border:1px solid var(--rc-line);border-radius:14px;background:#fff;cursor:pointer}
    .rc-device.is-selected{border-color:#0866E8;box-shadow:0 0 0 3px rgba(8,102,232,.12)}
    .rc-device-name{font-weight:800;font-size:14px}
    .rc-detail{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
    .rc-detail .rc-card:nth-child(3),.rc-detail .rc-card:nth-child(4){grid-column:1/-1}
    @media (max-width:860px){.rc-detail{grid-template-columns:1fr}}
    .rc-card{padding:18px;border:1px solid var(--rc-line);border-radius:16px;background:#fff;min-width:0}
    .rc-card h2{display:flex;align-items:center;gap:8px;font-size:15px;margin:0 0 12px}
    .rc-wide{margin-top:14px}
    .rc-muted{color:var(--rc-muted);font-size:13px;line-height:1.5}
    .rc-small{color:var(--rc-muted);font-size:12px;line-height:1.5;margin:8px 0 0;display:flex;gap:6px;align-items:flex-start}
    .rc-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;font-size:11px;font-weight:800}
    .rc-teal{background:#e6f7f3;color:#0b7a60}.rc-slate{background:#eef2f6;color:#4a5d72}.rc-amber{background:#fff6e6;color:#9a5b00}.rc-blue{background:#eaf2ff;color:#0b4a9e}.rc-red{background:#fff0ee;color:#a52a1a}
    .rc-facts{display:grid;gap:8px;margin:0}.rc-facts div{display:grid;grid-template-columns:120px 1fr;gap:8px;font-size:13px}.rc-facts dt{color:var(--rc-muted)}.rc-facts dd{margin:0;font-weight:700}
    .rc-legend{list-style:none;padding:0;margin:10px 0 0;display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:#4a5d72}
    .rc-legend li{display:flex;align-items:center;gap:6px}.rc-swatch{width:12px;height:12px;border-radius:50%;display:inline-block}
    .rc-sw-green{background:#0E9F6E}.rc-sw-blue{background:#0866E8}.rc-sw-amber{background:#D97706}
    .rc-timeline{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:12px}
    .rc-timeline li{border-left:3px solid var(--rc-line);padding-left:12px}.rc-timeline p{margin:4px 0;font-size:13px}
    .rc-tl-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:#4a5d72;font-weight:700}
    .rc-notice-inline{border-top:1px solid var(--rc-line);padding-top:10px;margin-top:12px}
    .rc-radio{border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:8px;font-size:13px}.rc-radio label{display:flex;gap:8px;align-items:center}
    .rc-link{display:inline-flex;align-items:center;gap:4px;margin-top:12px;color:#0866E8;font-weight:800;font-size:12px;text-decoration:none}
    .rc-consent ul{padding-left:18px;font-size:13px;color:#33475b;line-height:1.5}.rc-check{display:flex;gap:8px;font-size:13px;margin:10px 0}.rc-actions{display:flex;gap:8px;flex-wrap:wrap}
    .rc-scanners{list-style:none;padding:0;margin:8px 0;display:flex;flex-direction:column;gap:8px}
    .rc-scanners li{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:12px;border:1px solid var(--rc-line);border-radius:12px;font-size:13px}
    .rc-details{margin-top:10px;font-size:13px;color:#33475b}.rc-details ul{padding-left:18px;line-height:1.5}
    .rc-footnote{display:flex;gap:6px;align-items:center;color:var(--rc-muted);font-size:12px;margin-top:18px}
  `}</style>;
}
