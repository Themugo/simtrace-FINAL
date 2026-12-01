"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "../../../lib/auth";
import PersonalAccountNav from "../../../components/PersonalAccountNav";
import EnrollmentStatusView, { levelLabel, Pill } from "../../../components/enrollment/EnrollmentStatusView";
import { currentIdentity, enrollmentApi, type EnrollmentStatus } from "../../../lib/enrollment/api";
import "../enrollment.css";

/** Device security dashboard: every value shown is returned by the backend for this account. */
export default function DeviceSecurityPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [installations, setInstallations] = useState<any[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<EnrollmentStatus | null>(null);
  const [localInstallation, setLocalInstallation] = useState<string | null>(null);
  const [ledger, setLedger] = useState<{ valid: boolean; length: number } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(preferred?: string) {
    setError("");
    try {
      const list = await enrollmentApi.installations();
      setInstallations(list);
      const pick = preferred ?? selected ?? list.find((i) => i.status === "active")?.installationId ?? list[0]?.installationId ?? null;
      setSelected(pick);
      if (pick) { setStatus(await enrollmentApi.status(pick)); setLedger(null); } else setStatus(null);
    } catch (e: any) { setError(e?.message || "Security information is temporarily unavailable."); }
  }

  useEffect(() => {
    if (!loading && !user) { router.push("/login"); return; }
    if (user) {
      void currentIdentity(user.id).then((identity) => setLocalInstallation(identity?.installationId ?? null));
      void load();
    }
  }, [user, loading]);

  async function revoke(installationId: string) {
    if (!confirm("Revoke this installation? It will immediately stop working for sensitive actions. Use this if the device is lost, replaced or you do not recognise it.")) return;
    setBusy(true);
    try { await enrollmentApi.revoke(installationId, "user_request", user?.id); await load(installationId); } catch (e: any) { setError(e?.message || "Revocation failed."); } finally { setBusy(false); }
  }

  async function acknowledge(eventId: string) {
    try { await enrollmentApi.acknowledge(eventId, "Acknowledged by device owner"); if (selected) setStatus(await enrollmentApi.status(selected)); } catch (e: any) { setError(e?.message || "Could not acknowledge."); }
  }

  async function withdraw(capability: string) {
    if (!selected) return;
    try { await enrollmentApi.withdrawConsent(selected, capability); setStatus(await enrollmentApi.status(selected)); } catch (e: any) { setError(e?.message || "Could not withdraw consent."); }
  }

  async function verifyLedger() {
    if (!selected) return;
    try { setLedger(await enrollmentApi.verifyLedger(selected)); } catch (e: any) { setError(e?.message || "Could not verify history."); }
  }

  return <div className="simtrace-enrollment">
    <PersonalAccountNav />
    <header className="en-hero">
      <span className="en-kicker">Personal workspace · device security</span>
      <h1>Device security</h1>
      <p>Enrollment level, installation identity, integrity, identifiers, permissions and security events for each SIMTRACE installation on your account.</p>
    </header>
    {error && <div className="en-notice danger" role="alert">{error}</div>}

    <section className="en-card" style={{ marginBottom: 14 }} aria-labelledby="inst-list-h">
      <div className="en-row" style={{ justifyContent: "space-between" }}>
        <h2 id="inst-list-h" style={{ margin: 0 }}>Installations</h2>
        <Link className="en-btn" href="/devices/enroll">Enroll this browser</Link>
      </div>
      {installations.length === 0 ? <p className="en-muted" style={{ marginTop: 10 }}>No installations yet. Enroll from the SIMTRACE mobile app for full protection, or enroll this browser.</p> :
        <div className="en-table-wrap" style={{ marginTop: 10 }}>
          <table className="en-table">
            <thead><tr><th>Installation</th><th>Platform</th><th>Status</th><th>Last check</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{installations.map((inst) => <tr key={inst.installationId} aria-selected={inst.installationId === selected}>
              <td><button className="en-btn secondary" style={{ minHeight: 36, padding: "4px 10px" }} onClick={() => load(inst.installationId)}>{inst.model || inst.platform} {inst.installationId === localInstallation ? "(this browser)" : ""}</button><div className="en-mono en-muted">{inst.installationId.slice(0, 8)}…</div></td>
              <td>{inst.platform} · v{inst.appVersion}</td>
              <td><Pill tone={inst.status === "active" ? "ok" : inst.status === "pending_key" ? "warn" : "danger"}>{inst.status.replace(/_/g, " ")}</Pill></td>
              <td>{inst.lastAuthenticatedAt ? new Date(inst.lastAuthenticatedAt).toLocaleString() : "—"}</td>
              <td>{["active", "pending_key", "suspended"].includes(inst.status) && <button className="en-btn danger" style={{ minHeight: 36, padding: "4px 10px" }} disabled={busy} onClick={() => revoke(inst.installationId)}>Revoke</button>}</td>
            </tr>)}</tbody>
          </table>
        </div>}
    </section>

    {status && <>
      <section className="en-card" style={{ marginBottom: 14 }}>
        <div className="en-row" style={{ justifyContent: "space-between" }}>
          <div>
            <h2 style={{ margin: 0 }}>{status.device?.deviceName || status.installation.model || "Selected installation"}</h2>
            <p className="en-muted" style={{ margin: "4px 0 0" }}>{status.enrollment ? `${status.enrollment.track} enrollment · ${levelLabel(status.level)}` : "Enrollment not started"}</p>
          </div>
          <div className="en-row">
            <button className="en-btn secondary" onClick={verifyLedger}>Verify history integrity</button>
            {status.device && <Link className="en-btn secondary" href={`/devices/${status.device.deviceId}`}>Device record & recovery</Link>}
          </div>
        </div>
        {ledger && <div className={`en-notice ${ledger.valid ? "" : "danger"}`} role="status">{ledger.valid ? `Enrollment history verified: ${ledger.length} hash-chained events, none altered.` : "Enrollment history failed verification. Contact SIMTRACE support."}</div>}
      </section>
      <EnrollmentStatusView status={status} onAcknowledge={acknowledge} onWithdraw={withdraw} />
    </>}
  </div>;
}
