"use client";
import { useEffect, useState, type FormEvent, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { api } from "../../lib/api";
import PersonalAccountNav from "../../components/PersonalAccountNav";
import { useAuth } from "../../lib/auth";

type Device = { id?: string; _id?: string; make?: string; model?: string; deviceName?: string; imei?: string; status: string; ownershipVerificationStatus?: string; isOwner?: boolean };
type Report = { id: string; caseReference: string; deviceId: string; classification: string; description: string; status: string; createdAt: string; caseUpdates?: Array<{ message: string; submittedAt: string }>; recoveryUpdates?: Array<{ circumstances: string; possessionStatus: string; submittedAt: string }>; reviewerNotes?: string; resolutionNote?: string };

const panel: CSSProperties = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: "1rem" };
const field: CSSProperties = { width: "100%", padding: "0.7rem", borderRadius: 8, border: "1px solid var(--border)", background: "var(--bg)", color: "var(--text)" };
const active = ["ACTIVE", "UNDER_REVIEW", "RECOVERY_REPORTED", "AWAITING_OWNER_CONFIRMATION", "ESCALATED"];

async function uploadPrivateEvidence(deviceId: string, file: File): Promise<string> {
  const allowed = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
  if (!allowed.includes(file.type)) throw new Error("Evidence must be PDF, JPEG, PNG or WebP.");
  if (file.size < 1 || file.size > 10 * 1024 * 1024) throw new Error("Evidence must be 10 MB or smaller.");
  if (!globalThis.crypto?.subtle) throw new Error("Secure evidence hashing is unavailable in this browser context.");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(digest)).map(v => v.toString(16).padStart(2, "0")).join("");
  const intent = await api.post(`/api/devices/${deviceId}/evidence/upload-intent`, {
    evidenceType: "other", originalName: file.name, mimeType: file.type, sizeBytes: file.size, sha256,
  });
  const uploaded = await fetch(intent.uploadUrl, { method: "PUT", headers: intent.requiredHeaders || {}, body: file });
  if (!uploaded.ok) throw new Error("Private evidence upload failed. The case was not submitted with this attachment.");
  const completed = await api.post(`/api/devices/${deviceId}/evidence/${intent.evidenceId}/complete`, {});
  if (completed.status !== "available" || completed.malwareScanStatus !== "clean") throw new Error("Evidence did not pass the configured malware scan and cannot be attached.");
  return intent.evidenceId;
}

export default function RecoveryPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [devices, setDevices] = useState<Device[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [classification, setClassification] = useState("lost");
  const [description, setDescription] = useState("");
  const [lastKnownAt, setLastKnownAt] = useState("");
  const [locationLabel, setLocationLabel] = useState("");
  const [recoveryText, setRecoveryText] = useState<Record<string, string>>({});
  const [recoveryPossession, setRecoveryPossession] = useState<Record<string, string>>({});
  const [caseUpdateText, setCaseUpdateText] = useState<Record<string, string>>({});
  const [reportEvidence, setReportEvidence] = useState<File | null>(null);
  const [recoveryEvidence, setRecoveryEvidence] = useState<Record<string, File | null>>({});
  const [caseUpdateEvidence, setCaseUpdateEvidence] = useState<Record<string, File | null>>({});
  const [reauthPassword, setReauthPassword] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const [ds, rs] = await Promise.all([api.get("/api/devices"), api.get("/api/recovery/reports/mine")]);
    const owned = (Array.isArray(ds) ? ds : []).filter((d: Device) => d.isOwner && d.ownershipVerificationStatus === "verified");
    setDevices(owned); setReports(Array.isArray(rs) ? rs : []);
    if (!deviceId && owned.length) setDeviceId(String(owned[0].id || owned[0]._id));
  }
  useEffect(() => { if (!loading && !user) router.push("/login"); if (user) load().catch((e: any) => setError(e.message || "Unable to load recovery records.")); }, [user, loading]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const evidenceIds = reportEvidence ? [await uploadPrivateEvidence(deviceId, reportEvidence)] : [];
      await api.post("/api/recovery/reports", {
        deviceId, classification, description,
        lastKnownAt: lastKnownAt ? new Date(lastKnownAt).toISOString() : undefined,
        lastKnownLocation: locationLabel ? { label: locationLabel } : undefined,
        ownerConfirmation: true, contactPreference: "in_app", evidenceIds,
      });
      setDescription(""); setLocationLabel(""); setLastKnownAt(""); setReportEvidence(null);
      setNotice("Your lost-device report is active. SIMTRACE has recorded the case and applied its internal device restrictions. It has not remotely located or locked the handset.");
      await load();
    } catch (e: any) { setError(e.message || "Could not submit the report."); }
    finally { setBusy(false); }
  }
  async function addCaseUpdate(id: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const report = reports.find(item => item.id === id);
      const evidenceIds = report && caseUpdateEvidence[id] ? [await uploadPrivateEvidence(report.deviceId, caseUpdateEvidence[id]!)] : [];
      await api.post(`/api/recovery/reports/${id}/updates`, { message: caseUpdateText[id] || "", evidenceIds });
      setCaseUpdateText(v => ({ ...v, [id]: "" }));
      setCaseUpdateEvidence(v => ({ ...v, [id]: null }));
      setNotice("Your additional information was added to the case history.");
      await load();
    } catch (e: any) { setError(e.message || "Could not add case information."); }
    finally { setBusy(false); }
  }
  async function reportRecovery(id: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const report = reports.find(item => item.id === id);
      const evidenceIds = report && recoveryEvidence[id] ? [await uploadPrivateEvidence(report.deviceId, recoveryEvidence[id]!)] : [];
      await api.post(`/api/recovery/reports/${id}/recovery`, { circumstances: recoveryText[id] || "", possessionStatus: recoveryPossession[id] || "owner_possession", evidenceIds });
      setRecoveryEvidence(v => ({ ...v, [id]: null }));
      setNotice("Recovery reported. Confirm that the device is physically back under your control to proceed.");
      await load();
    } catch (e: any) { setError(e.message || "Could not submit recovery update."); }
    finally { setBusy(false); }
  }
  async function confirmRecovery(id: string) {
    const reason = window.prompt("Confirm the device is physically back under your control. Briefly describe the confirmation:");
    if (!reason || reason.trim().length < 5) return;
    const password = reauthPassword[id] || "";
    if (!password) { setError("Enter your account password to reauthenticate before confirming recovery."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      await api.post(`/api/recovery/reports/${id}/confirm-recovery`, { reason, password });
      setReauthPassword(v => ({ ...v, [id]: "" }));
      setNotice("Recovery confirmed. You can now close the case.");
      await load();
    } catch (e: any) { setError(e.message || "Could not confirm recovery."); }
    finally { setBusy(false); }
  }
  async function closeCase(id: string) {
    const reason = window.prompt("Reason for closing this recovered-device case:");
    if (!reason || reason.trim().length < 5) return;
    setBusy(true); setError("");
    try { await api.post(`/api/recovery/reports/${id}/close`, { reason }); setNotice("Recovery case closed. Its history remains available."); await load(); }
    catch (e: any) { setError(e.message || "Could not close the case."); }
    finally { setBusy(false); }
  }
  async function withdraw(id: string) {
    const reason = window.prompt("Why are you withdrawing this report?");
    if (!reason || reason.trim().length < 5) return;
    setBusy(true); setError("");
    try { await api.post(`/api/recovery/reports/${id}/withdraw`, { reason }); setNotice("Report withdrawn. Previously revoked delegated access is not automatically restored."); await load(); }
    catch (e: any) { setError(e.message || "Could not withdraw the report."); }
    finally { setBusy(false); }
  }

  if (loading) return <div style={{ maxWidth: 1000, margin: "2rem auto", padding: "1rem" }}>Loading recovery workspace…</div>;
  return <div style={{ maxWidth: 1000, margin: "2rem auto", padding: "0 1rem 3rem" }}>
    <PersonalAccountNav />
    <div style={{ marginBottom: "1.5rem" }}>
      <div style={{ color: "var(--sky)", fontSize: ".75rem", fontWeight: 800, letterSpacing: ".12em" }}>DEVICE SAFETY</div>
      <h1 style={{ margin: ".35rem 0", fontSize: "clamp(1.7rem,4vw,2.4rem)" }}>Lost-device reporting & recovery</h1>
      <p style={{ color: "var(--text2)", maxWidth: 760 }}>Report a missing device, follow its recovery case and confirm recovery when it is physically back under your control.</p>
    </div>
    {error && <div role="alert" style={{ ...panel, borderColor: "var(--rose)", color: "var(--rose)", marginBottom: 12 }}>{error}</div>}
    {notice && <div role="status" style={{ ...panel, borderColor: "var(--emerald)", marginBottom: 12 }}>{notice}</div>}
    <section style={{ ...panel, marginBottom: "1.25rem" }}>
      <h2 style={{ marginTop: 0 }}>Report a device lost or stolen</h2>
      {devices.length === 0 ? <p style={{ color: "var(--text2)" }}>You do not currently have a device with verified ownership eligible for owner-authorized reporting. Complete device ownership verification first.</p> :
      <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
        <label>Verified device<select required value={deviceId} onChange={e => setDeviceId(e.target.value)} style={field}>{devices.map(d => <option key={d.id || d._id} value={d.id || d._id}>{d.deviceName || [d.make,d.model].filter(Boolean).join(" ") || "Device"} · {d.imei || "Identifier masked"}</option>)}</select></label>
        <label>Report classification<select value={classification} onChange={e => setClassification(e.target.value)} style={field}><option value="lost">Lost</option><option value="suspected_theft">Suspected theft</option><option value="confirmed_theft">Confirmed theft</option><option value="missing">Missing / circumstances unclear</option><option value="compromised">Suspected device compromise</option></select></label>
        <label>What happened?<textarea required minLength={10} maxLength={3000} value={description} onChange={e => setDescription(e.target.value)} style={{ ...field, minHeight: 100 }} placeholder="Describe when and how the device went missing. Do not include passwords or account recovery codes." /></label>
        <label>Last known date and time (optional)<input type="datetime-local" value={lastKnownAt} onChange={e => setLastKnownAt(e.target.value)} style={field} /></label>
        <label>Last known location (optional)<input value={locationLabel} onChange={e => setLocationLabel(e.target.value)} style={field} maxLength={160} placeholder="General area only; avoid home addresses" /></label>
        <label>Supporting evidence (optional)<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e => setReportEvidence(e.target.files?.[0] || null)} style={field} /></label>
        <p style={{ color: "var(--text2)", fontSize: ".82rem", margin: 0 }}>Location is optional and accepts a general area only. SIMTRACE records an internal lost status and revokes delegated access. Remote location, operating-system lock and wipe are unavailable unless a supported provider is configured. Secure evidence upload remains unavailable until private storage and malware-scanning providers are configured.</p>
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}><input type="checkbox" required /> I confirm that I am the verified owner and that this report is accurate to the best of my knowledge.</label>
        <button disabled={busy || !deviceId} className="btn-primary" style={{ justifySelf: "start" }}>{busy ? "Submitting…" : "Submit lost-device report"}</button>
      </form>}
    </section>
    <section style={panel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0 }}>My recovery cases</h2><button className="btn-ghost" onClick={() => load().catch((e:any)=>setError(e.message))}>Refresh</button>
      </div>
      {reports.length === 0 ? <p style={{ color: "var(--text2)" }}>No lost-device reports yet.</p> : <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
        {reports.map(r => <article key={r.id} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div><strong>{r.caseReference}</strong><div style={{ color: "var(--text2)", fontSize: ".82rem" }}>{r.classification.replaceAll("_"," ")} · {new Date(r.createdAt).toLocaleString()}</div></div>
            <span style={{ fontSize: ".75rem", fontWeight: 800, padding: "4px 9px", borderRadius: 20, background: "var(--surface2)" }}>{r.status.replaceAll("_"," ")}</span>
          </div>
          <p style={{ color: "var(--text2)" }}>{r.description}</p>
          {r.reviewerNotes && <p><strong>Reviewer request:</strong> {r.reviewerNotes}</p>}
          {(r.caseUpdates || []).map((u, i) => <p key={i} style={{ fontSize: ".82rem", color: "var(--text2)" }}><strong>Case update:</strong> {u.message} <small>· {new Date(u.submittedAt).toLocaleString()}</small></p>)}
          {r.resolutionNote && <p><strong>Resolution:</strong> {r.resolutionNote}</p>}
          {active.includes(r.status) && <div style={{ display: "grid", gap: 8 }}>
            <textarea value={caseUpdateText[r.id] || ""} onChange={e => setCaseUpdateText(v => ({ ...v, [r.id]: e.target.value }))} style={{ ...field, minHeight: 65 }} placeholder="Add information or correct an earlier detail (minimum 5 characters)." />
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e => setCaseUpdateEvidence(v => ({ ...v, [r.id]: e.target.files?.[0] || null }))} style={field} />
            <button disabled={busy || (caseUpdateText[r.id] || "").trim().length < 5} className="btn-ghost" onClick={() => addCaseUpdate(r.id)}>Add case information</button>
            {r.status !== "AWAITING_OWNER_CONFIRMATION" && <><textarea value={recoveryText[r.id] || ""} onChange={e => setRecoveryText(v => ({ ...v, [r.id]: e.target.value }))} style={{ ...field, minHeight: 72 }} placeholder="Describe what happened (minimum 10 characters)." /><select value={recoveryPossession[r.id] || "owner_possession"} onChange={e => setRecoveryPossession(v => ({ ...v, [r.id]: e.target.value }))} style={field}><option value="owner_possession">Device is back in my possession</option><option value="third_party_possession">Device is with another person</option><option value="unknown">Possession is not yet clear</option></select><input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e => setRecoveryEvidence(v => ({ ...v, [r.id]: e.target.files?.[0] || null }))} style={field} /><button disabled={busy || (recoveryText[r.id] || "").trim().length < 10} className="btn-primary" onClick={() => reportRecovery(r.id)}>Submit recovery update</button></>}
            {r.status === "AWAITING_OWNER_CONFIRMATION" && <><input type="password" autoComplete="current-password" value={reauthPassword[r.id] || ""} onChange={e => setReauthPassword(v => ({ ...v, [r.id]: e.target.value }))} style={field} placeholder="Re-enter account password to confirm" /><button disabled={busy || !(reauthPassword[r.id] || "")} className="btn-primary" onClick={() => confirmRecovery(r.id)}>Reauthenticate and confirm recovery</button></>}
            <button disabled={busy} className="btn-ghost" onClick={() => withdraw(r.id)}>Withdraw report</button>
          </div>}
          {r.status === "RECOVERED_CONFIRMED" && <button disabled={busy} className="btn-primary" onClick={() => closeCase(r.id)}>Close recovery case</button>}
        </article>)}
      </div>}
    </section>
  </div>;
}
