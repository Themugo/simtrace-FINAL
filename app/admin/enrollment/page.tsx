"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../../lib/auth";
import { Pill } from "../../../components/enrollment/EnrollmentStatusView";
import { enrollmentApi } from "../../../lib/enrollment/api";
import "../../devices/enrollment.css";

/** Super Admin oversight: aggregates and security-event investigation. No raw identifiers are requested or shown. */
export default function AdminEnrollmentPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [overview, setOverview] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [filter, setFilter] = useState({ category: "", state: "open" });
  const [error, setError] = useState("");

  async function load() {
    setError("");
    try {
      setOverview(await enrollmentApi.adminOverview());
      const query = new URLSearchParams(Object.entries(filter).filter(([, v]) => v) as [string, string][]).toString();
      setEvents(await enrollmentApi.adminEvents(query ? `?${query}` : ""));
    } catch (e: any) { setError(e.message); }
  }

  useEffect(() => {
    if (!loading && (!user || !["admin", "super_admin"].includes(user.role))) { router.push("/login"); return; }
    if (user) void load();
  }, [user, loading, filter.category, filter.state]);

  async function resolve(id: string, resolution: string) {
    const note = prompt(`Investigation note for "${resolution.replace(/_/g, " ")}" (recorded in the audit log):`);
    if (!note || note.trim().length < 3) return;
    try { await enrollmentApi.adminResolve(id, resolution, note.trim()); await load(); } catch (e: any) { setError(e.message); }
  }

  const status = (value: any) => typeof value === "string" ? <Pill tone={value.startsWith("configured") ? "warn" : "neutral"}>{value.replace(/_/g, " ")}</Pill> : <Pill tone="warn">{value.length} configured · not certified</Pill>;

  return <div className="simtrace-enrollment simtrace-admin-workspace">
    <header className="en-hero">
      <span className="en-kicker">Super Admin · enrollment oversight</span>
      <h1>Device enrollment & identity assurance</h1>
      <p>System-wide enrollment statistics, platform verification configuration and security-event investigation. Aggregates only — raw device identifiers are never exposed here.</p>
    </header>
    {error && <div className="en-notice danger" role="alert">{error}</div>}
    {overview && <div className="en-grid" style={{ marginBottom: 14 }}>
      <section className="en-card"><h2>Enrollment levels</h2><ul className="en-req">{Object.entries(overview.levels).map(([level, count]) => <li key={level}><span>{level}</span><span>{String(count)} enrollments</span></li>)}</ul>
        <p className="en-muted" style={{ marginTop: 10 }}>Consumer {overview.tracks.consumer} · Enterprise {overview.tracks.enterprise}</p></section>
      <section className="en-card"><h2>Active installations</h2><ul className="en-req">{Object.entries(overview.activeInstallationsByPlatform).map(([p, c]) => <li key={p}><span>•</span><span>{p}: {String(c)}</span></li>)}</ul></section>
      <section className="en-card"><h2>Platform verification</h2><ul className="en-req">
        <li><span>•</span><span>Google Play Integrity {status(overview.integrations.googlePlayIntegrity)}</span></li>
        <li><span>•</span><span>Apple App Attest {status(overview.integrations.appleAppAttest)}</span></li>
        <li><span>•</span><span>Enterprise MDM/EMM {status(overview.integrations.enterpriseManagementProviders)}</span></li>
        <li><span>•</span><span>Authoritative IMEI verification {status(overview.integrations.authoritativeImeiVerification)}</span></li>
      </ul></section>
      <section className="en-card"><h2>Open security events</h2><ul className="en-req">{Object.entries(overview.openSecurityEventsByCategory).map(([c, n]) => <li key={c}><span>•</span><span><Pill tone={["high", "critical"].includes(c) ? "danger" : c === "medium" ? "warn" : "neutral"}>{c}</Pill> {String(n)}</span></li>)}</ul></section>
    </div>}
    <section className="en-card">
      <div className="en-row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>Security event investigation</h2>
        <div className="en-row">
          <select aria-label="Category" value={filter.category} onChange={(e) => setFilter({ ...filter, category: e.target.value })} className="en-btn secondary"><option value="">All categories</option>{["critical", "high", "medium", "low", "informational"].map((c) => <option key={c}>{c}</option>)}</select>
          <select aria-label="State" value={filter.state} onChange={(e) => setFilter({ ...filter, state: e.target.value })} className="en-btn secondary"><option value="">All states</option>{["open", "acknowledged", "resolved_benign", "resolved_confirmed", "dismissed"].map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}</select>
        </div>
      </div>
      {events.length === 0 ? <p className="en-muted">No events match.</p> : <div className="en-table-wrap"><table className="en-table">
        <thead><tr><th>When</th><th>Event</th><th>Evidence</th><th>Enforcement</th><th>State</th><th>Decide</th></tr></thead>
        <tbody>{events.map((e) => <tr key={e._id}>
          <td>{new Date(e.occurredAt).toLocaleString()}</td>
          <td><Pill tone={["high", "critical"].includes(e.category) ? "danger" : e.category === "medium" ? "warn" : "neutral"}>{e.category}</Pill> {e.type.replace(/_/g, " ")}<div className="en-muted">{e.explanation}</div><div className="en-muted">confidence {e.confidence} · score {e.score}</div></td>
          <td>{e.evidenceSource}<div className="en-mono en-muted">audit {String(e.auditRef).slice(-8)}</div></td>
          <td>{(e.enforcementApplied || []).map((x: string) => x.replace(/_/g, " ")).join(", ") || "none"}</td>
          <td>{e.resolutionState.replace(/_/g, " ")}</td>
          <td>{["open", "acknowledged"].includes(e.resolutionState) && <div className="en-row">
            <button className="en-btn secondary" style={{ minHeight: 32, padding: "4px 8px" }} onClick={() => resolve(e._id, "resolved_benign")}>Benign</button>
            <button className="en-btn danger" style={{ minHeight: 32, padding: "4px 8px" }} onClick={() => resolve(e._id, "resolved_confirmed")}>Confirmed</button>
            <button className="en-btn secondary" style={{ minHeight: 32, padding: "4px 8px" }} onClick={() => resolve(e._id, "dismissed")}>Dismiss</button>
          </div>}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </div>;
}
