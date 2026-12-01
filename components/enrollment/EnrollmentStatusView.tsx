'use client';
import type { EnrollmentStatus } from '../../lib/enrollment/api';

const LEVEL_LABEL: Record<string, string> = {
  L0: 'Identified', L1: 'Enrolled', L2: 'Integrity checked', L3: 'Identity corroborated', L4: 'Enterprise managed',
};

export function levelLabel(level: string): string {
  return LEVEL_LABEL[level] ?? level;
}

export function Pill({ tone, children }: { tone: 'ok' | 'warn' | 'danger' | 'info' | 'neutral'; children: React.ReactNode }) {
  return <span className={`en-pill ${tone}`}>{children}</span>;
}

const CATEGORY_TONE: Record<string, 'ok' | 'warn' | 'danger' | 'info' | 'neutral'> = {
  informational: 'neutral', low: 'info', medium: 'warn', high: 'danger', critical: 'danger',
};

const PERMISSION_TONE: Record<string, 'ok' | 'warn' | 'danger' | 'info' | 'neutral'> = {
  granted: 'ok', denied: 'neutral', revoked: 'neutral', not_requested: 'neutral', restricted: 'warn', temporarily_unavailable: 'warn',
};

function words(value: string) { return value.replace(/_/g, ' '); }

/** Renders backend-verified enrollment status only. No client-side scores or percentages. */
export default function EnrollmentStatusView({ status, onAcknowledge, onWithdraw }: {
  status: EnrollmentStatus;
  onAcknowledge?: (eventId: string) => void;
  onWithdraw?: (capability: string) => void;
}) {
  const levels = status.enrollment?.track === 'enterprise' ? ['L0', 'L1', 'L2', 'L3', 'L4'] : ['L0', 'L1', 'L2', 'L3'];
  const inst = status.installation;
  return <div className="en-grid">
    <section className="en-card" aria-labelledby="en-level-h">
      <h2 id="en-level-h">Protection level</h2>
      <div className="en-row" style={{ marginBottom: 10 }}>
        <span className="en-level">{status.level}<small>{levelLabel(status.level)}</small></span>
        {status.enrollment && <Pill tone="info">{status.enrollment.track} track</Pill>}
        {status.cappedBy && <Pill tone="warn">limited: {words(status.cappedBy)}</Pill>}
      </div>
      <p className="en-muted">Levels are computed by the SIMTRACE server from evidence it verified itself. {status.level === 'L0' ? 'This device is not yet enrolled.' : ''}</p>
      <ul className="en-req">
        {status.requirements.filter((r) => levels.includes(r.level)).map((r) => <li key={r.key}>
          <span aria-hidden="true" style={{ color: r.satisfied ? '#16B879' : '#8EA8C5' }}>{r.satisfied ? '✓' : '○'}</span>
          <span><strong>{r.level}</strong> · {r.label}<span className="sr-only">{r.satisfied ? ' — satisfied' : ' — outstanding'}</span></span>
          {r.detail && <span className="en-detail">{r.detail}</span>}
        </li>)}
      </ul>
    </section>

    <section className="en-card" aria-labelledby="en-inst-h">
      <h2 id="en-inst-h">Installation identity</h2>
      <div className="en-row" style={{ marginBottom: 8 }}>
        <Pill tone={inst.status === 'active' ? 'ok' : inst.status === 'pending_key' ? 'warn' : 'danger'}>{words(inst.status)}</Pill>
        <Pill tone="neutral">{inst.platform}</Pill>
        {inst.activeKey && <Pill tone="info">{words(inst.activeKey.storageClaim)}</Pill>}
      </div>
      <p className="en-muted">Installation <span className="en-mono">{inst.installationId}</span></p>
      {inst.activeKey && <p className="en-muted">Key <span className="en-mono">{inst.activeKey.keyId.slice(0, 16)}…</span> · ES256 · registered {new Date(inst.activeKey.createdAt).toLocaleString()}</p>}
      {inst.platform === 'web' && <div className="en-notice">Browser keys are software keys kept in this browser profile. They are not hardware-backed and browsers cannot provide platform attestation.</div>}
      {inst.restrictions?.stepUpRequired && <div className="en-notice warn">Additional verification is required before sensitive actions.</div>}
      {inst.restrictions?.sensitiveActionsBlocked && <div className="en-notice danger">Sensitive actions are restricted pending security review.</div>}
      <p className="en-muted">Last successful security check: {status.lastSuccessfulSecurityCheck ? new Date(status.lastSuccessfulSecurityCheck).toLocaleString() : 'never'}</p>
    </section>

    <section className="en-card" aria-labelledby="en-int-h">
      <h2 id="en-int-h">Platform integrity</h2>
      <div className="en-row" style={{ marginBottom: 8 }}>
        <Pill tone={status.integrity.outcome === 'verified' ? 'ok' : status.integrity.outcome === 'rejected' ? 'danger' : 'neutral'}>{words(status.integrity.outcome)}</Pill>
        {status.integrity.provider && <Pill tone="neutral">{words(status.integrity.provider)}</Pill>}
      </div>
      {status.integrity.verifiedAt && <p className="en-muted">Last attestation {new Date(status.integrity.verifiedAt).toLocaleString()}{status.integrity.expiresAt ? ` · valid until ${new Date(status.integrity.expiresAt).toLocaleString()}` : ''}</p>}
      {status.integrity.reasons && status.integrity.reasons.length > 0 && <p className="en-muted">Reasons: {status.integrity.reasons.map(words).join(', ')}</p>}
      {status.integrity.outcome === 'unsupported' && <p className="en-muted">Not available in web browsers. Use the SIMTRACE Android or iOS app to reach L2 and above.</p>}
    </section>

    <section className="en-card" aria-labelledby="en-id-h">
      <h2 id="en-id-h">Physical identifiers</h2>
      {status.device ? <p className="en-muted">Linked device: {status.device.deviceName || [status.device.make, status.device.model].filter(Boolean).join(' ') || 'Device'} · ownership {words(status.device.ownershipVerificationStatus || 'not_submitted')}</p> : <p className="en-muted">No device record linked yet.</p>}
      {status.identity.length === 0 ? <p className="en-muted">No identifiers captured.</p> : <ul className="en-req">
        {status.identity.map((item, index) => <li key={index}>
          <span aria-hidden="true">#</span>
          <span><span className="en-mono">{item.maskedValue}</span> · {words(item.identifierType)} · {words(item.captureMethod)}</span>
          <span className="en-detail">
            <Pill tone={item.verificationStatus === 'conflict' ? 'warn' : 'neutral'}>{words(item.verificationStatus)}</Pill>{' '}
            <Pill tone="neutral">{words(item.provenanceAuthority)}</Pill>{' '}
            {item.authoritativeVerification === 'unavailable' && 'Format validated — authoritative network verification unavailable.'}
          </span>
        </li>)}
      </ul>}
    </section>

    <section className="en-card" aria-labelledby="en-cap-h">
      <h2 id="en-cap-h">Capabilities & permissions</h2>
      {status.capabilities.length === 0 ? <p className="en-muted">No capabilities reported yet. Permissions are only requested when you use a feature.</p> : <ul className="en-req">
        {status.capabilities.map((c) => <li key={c.capability}>
          <span aria-hidden="true">•</span>
          <span><strong>{words(c.capability)}</strong> <Pill tone={c.platformSupport === 'supported' ? PERMISSION_TONE[c.permissionState] ?? 'neutral' : 'neutral'}>{c.platformSupport === 'supported' ? words(c.permissionState) : words(c.platformSupport)}</Pill>{' '}
            {c.consentState === 'withdrawn' && <Pill tone="neutral">consent withdrawn</Pill>}</span>
          <span className="en-detail">{c.purpose}{c.availabilityReason ? ` — ${c.availabilityReason}` : ''}
            {onWithdraw && c.consentState === 'given' && <> <button type="button" className="en-btn secondary" style={{ minHeight: 32, padding: '4px 10px', marginTop: 6 }} onClick={() => onWithdraw(c.capability)}>Withdraw consent</button></>}
          </span>
        </li>)}
      </ul>}
    </section>

    <section className="en-card" aria-labelledby="en-ev-h">
      <h2 id="en-ev-h">Security events</h2>
      {status.securityEvents.length === 0 ? <p className="en-muted">No security events recorded for this installation.</p> : <ul className="en-req">
        {status.securityEvents.map((event) => <li key={event.id}>
          <span aria-hidden="true">!</span>
          <span><Pill tone={CATEGORY_TONE[event.category] ?? 'neutral'}>{event.category}</Pill> {words(event.type)} · {new Date(event.occurredAt).toLocaleString()}</span>
          <span className="en-detail">{event.explanation} <br />Recommended: {event.recommendedResponse} · <em>{words(event.resolutionState)}</em>
            {onAcknowledge && event.resolutionState === 'open' && <> <button type="button" className="en-btn secondary" style={{ minHeight: 32, padding: '4px 10px', marginTop: 6 }} onClick={() => onAcknowledge(event.id)}>Acknowledge</button></>}
          </span>
        </li>)}
      </ul>}
    </section>

    <section className="en-card" aria-labelledby="en-prot-h">
      <h2 id="en-prot-h">Available protection</h2>
      <ul className="en-req">
        {status.protection.map((p) => <li key={p.feature}>
          <span aria-hidden="true" style={{ color: p.available ? '#16B879' : '#8EA8C5' }}>{p.available ? '✓' : '○'}</span>
          <span>{p.label}</span>
          {!p.available && p.reason && <span className="en-detail">{p.reason}</span>}
        </li>)}
      </ul>
    </section>
  </div>;
}
