"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../lib/auth";
import { useToast } from "../../components/ToastProvider";
import { api } from "../../lib/api";

type Device = { _id: string; imei?: string; make?: string; model?: string; status: string };
type Evidence = { id: string; sha256?: string; sourceMethod?: string; receivedAt?: string; legalHold?: boolean; retentionUntil?: string; evidenceType: string; originalName: string; mimeType: string; sizeBytes: number; status: string; malwareScanStatus: string; malwareScan?: { provider?: string; version?: string; scannedAt?: string; detection?: string; failureReason?: string; retryCount?: number }; createdAt: string };
type CustodyEvent = { sequence: number; action: string; actorRole: string; occurredAt: string; eventHash: string; previousEventHash: string };

export default function EvidencePage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [devices, setDevices] = useState<Device[]>([]);
  const [selected, setSelected] = useState<Device | null>(null);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [events, setEvents] = useState<Record<string, CustodyEvent[]>>({});
  const [verification, setVerification] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadKey, setUploadKey] = useState("");
  const [uploadType, setUploadType] = useState("other");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadMessage, setUploadMessage] = useState("");

  useEffect(() => {
    if (!authLoading && !user) { router.push("/login"); return; }
    if (user) void loadDevices();
  }, [user, authLoading]);

  async function loadDevices() {
    try {
      const rows = await api.myDevices();
      setDevices(rows || []);
      if (rows?.length) await selectDevice(rows[0]);
    } catch (error: any) { toast?.add(`Failed to load devices: ${error.message}`, "danger"); }
    finally { setLoading(false); }
  }

  async function selectDevice(device: Device) {
    setSelected(device);
    setEvidence([]);
    try {
      const result = await api.get(`/api/devices/${device._id}/evidence`);
      const rows: Evidence[] = Array.isArray(result) ? result : (result?.evidence || []);
      setEvidence(rows);
      const custody: Record<string, CustodyEvent[]> = {};
      for (const item of rows) {
        try {
          const data = await api.get(`/api/devices/${device._id}/evidence/${item.id}/custody`);
          custody[item.id] = data.events || [];
        } catch { custody[item.id] = []; }
      }
      setEvents(custody);
    } catch (error: any) { toast?.add(`Could not load evidence: ${error.message}`, "danger"); }
  }

  async function uploadEvidence() {
    if (!selected || !uploadFile || uploading) return;
    if (uploadFile.size < 1 || uploadFile.size > 10 * 1024 * 1024) { setUploadMessage("Choose a file between 1 byte and 10 MB."); return; }
    if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(uploadFile.type)) { setUploadMessage("Supported formats are PDF, JPEG, PNG and WebP."); return; }
    setUploading(true); setUploadProgress(0); setUploadMessage("Calculating file digest…");
    try {
      const digest = await crypto.subtle.digest("SHA-256", await uploadFile.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, "0")).join("");
      const idempotencyKey = uploadKey || crypto.randomUUID(); setUploadKey(idempotencyKey);
      const intent = await api.postWithHeaders(`/api/devices/${selected._id}/evidence/upload-intent`, {
        evidenceType: uploadType, originalName: uploadFile.name, mimeType: uploadFile.type,
        sizeBytes: uploadFile.size, sha256, sourceMethod: "web_upload",
      }, { "Idempotency-Key": idempotencyKey });
      if (!intent.uploadUrl) {
        setUploadMessage(`This idempotent submission already exists with status: ${intent.status}.`);
        setUploadFile(null); setUploadKey(""); await selectDevice(selected); return;
      }
      setUploadMessage("Uploading to private quarantine storage…");
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest(); xhr.open("PUT", intent.uploadUrl);
        Object.entries(intent.requiredHeaders || { "Content-Type": uploadFile.type }).forEach(([key, value]) => xhr.setRequestHeader(key, String(value)));
        xhr.upload.onprogress = event => { if (event.lengthComputable) setUploadProgress(Math.round((event.loaded / event.total) * 100)); };
        xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Private storage upload failed (${xhr.status}).`));
        xhr.onerror = () => reject(new Error("Private storage upload failed because the storage endpoint could not be reached."));
        xhr.send(uploadFile);
      });
      setUploadProgress(100);
      setUploadMessage("Upload received. Verifying integrity and scanning for malware…");
      const completed = await api.post(`/api/devices/${selected._id}/evidence/${intent.evidenceId}/complete`, {});
      setUploadMessage(`Evidence processing result: ${completed.status} · malware scan: ${completed.malwareScanStatus}.`);
      setUploadFile(null); setUploadKey("");
      await selectDevice(selected);
    } catch (error: any) {
      setUploadMessage(`Evidence upload could not complete: ${error.message}. The evidence remains unavailable unless the server confirms a clean scan.`);
    } finally { setUploading(false); }
  }

  async function verify(device: Device, item: Evidence) {
    setVerification(v => ({ ...v, [item.id]: "Checking custody chain…" }));
    try {
      const result = await api.post(`/api/devices/${device._id}/evidence/${item.id}/verify-custody`, {});
      setVerification(v => ({ ...v, [item.id]: result.valid ? `Valid chain · ${result.eventCount} events · ${result.calculatedHeadHash}` : `Verification failed · ${result.failures.join("; ")}` }));
    } catch (error: any) { setVerification(v => ({ ...v, [item.id]: `Verification unavailable: ${error.message}` })); }
  }

  async function toggleLegalHold(device: Device, item: Evidence) {
    try {
      await api.patch(`/api/devices/${device._id}/evidence/${item.id}/legal-hold`, { active: !item.legalHold, reason: item.legalHold ? "Authorized reviewer released the evidence hold." : "Authorized reviewer applied a preservation hold." });
      await selectDevice(device);
      toast?.add(item.legalHold ? "Legal hold released." : "Legal hold applied.", "success");
    } catch (error: any) { toast?.add(`Legal-hold update failed: ${error.message}`, "danger"); }
  }

  async function rescanEvidence(device: Device, item: Evidence) {
    try {
      const result = await api.post(`/api/devices/${device._id}/evidence/${item.id}/rescan`, {});
      toast?.add(`Rescan result: ${result.status} (${result.malwareScanStatus}).`, "success");
      await selectDevice(device);
    } catch (error: any) { toast?.add(`Evidence rescan failed: ${error.message}`, "danger"); }
  }

  async function downloadEvidence(device: Device, item: Evidence) {
    try {
      const result = await api.post(`/api/devices/${device._id}/evidence/${item.id}/download`, {});
      if (!result.downloadUrl) throw new Error("The server did not issue a private download URL.");
      window.open(result.downloadUrl, "_blank", "noopener,noreferrer");
      setVerification(v => ({ ...v, [item.id]: "A short-lived private download was authorized. This does not prove the file was downloaded." }));
    } catch (error: any) { setVerification(v => ({ ...v, [item.id]: `Download unavailable: ${error.message}` })); }
  }

  async function exportManifest(device: Device, item: Evidence) {
    setVerification(v => ({ ...v, [item.id]: "Preparing signed manifest…" }));
    try {
      const result = await api.post(`/api/devices/${device._id}/evidence/${item.id}/export-manifest`, {});
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = `SIMTRACE-EVIDENCE-MANIFEST-${item.id}.json`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
      setVerification(v => ({ ...v, [item.id]: "Signed metadata manifest exported. Independently verify its Ed25519 signature and evidence-file hash." }));
    } catch (error: any) { setVerification(v => ({ ...v, [item.id]: `Manifest export unavailable: ${error.message}` })); }
  }

  if (authLoading || loading) return <p style={{ padding: "2rem" }}>Loading evidence workspace…</p>;

  return <main style={{ maxWidth: 1100, margin: "0 auto", padding: "2rem 1rem" }}>
    <header style={{ marginBottom: 24 }}>
      <h1>Evidence &amp; Chain of Custody</h1>
      <p style={{ color: "var(--muted)" }}>Review submitted evidence, its verification state and its recorded handling history.</p>
    </header>
    <section className="card" style={{ marginBottom: 20 }}>
      <h2>Capture and storage safeguards</h2>
      <p>SIMTRACE does not silently activate cameras, microphones or background capture. Evidence must be deliberately submitted through an authorized workflow.</p>
      <p>New submissions are sent to private quarantine storage, integrity-checked and scanned before they can become available. If either provider is unavailable or misconfigured, the upload workflow fails closed. A recorded clean scan is not a claim of legal admissibility.</p>
    </section>
    {devices.length === 0 ? <section className="card">No devices are available to this account.</section> : <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 1fr) 2fr", gap: 20 }}>
      <nav className="card" aria-label="Devices" style={{ display: "grid", alignContent: "start", gap: 8 }}>
        <h2>Devices</h2>
        {devices.map(device => <button key={device._id} className="btn-secondary" onClick={() => void selectDevice(device)} aria-pressed={selected?._id === device._id}>
          {[device.make, device.model].filter(Boolean).join(" ") || "Registered device"} · {device.status}
        </button>)}
      </nav>
      <section className="card">
        <div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 16, marginBottom: 16 }}>
          <h2>Submit evidence</h2>
          <p>Choose a file for the selected device. Maximum size: 10 MB. Supported formats: PDF, JPEG, PNG and WebP.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select aria-label="Evidence type" value={uploadType} onChange={event => setUploadType(event.target.value)}>
              <option value="purchase_receipt">Purchase receipt</option><option value="manufacturer">Manufacturer document</option><option value="carrier">Carrier document</option><option value="organization_assignment">Organization assignment</option><option value="identity_document">Identity document</option><option value="other">Other</option>
            </select>
            <input aria-label="Evidence file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={event => { const file = event.target.files?.[0] || null; setUploadFile(file); setUploadKey(file ? crypto.randomUUID() : ""); }} />
            <button className="btn-primary" disabled={!selected || !uploadFile || uploading} onClick={() => void uploadEvidence()}>{uploading ? "Processing…" : "Upload evidence"}</button>
          </div>
          {uploading && <progress aria-label="Evidence upload progress" value={uploadProgress} max={100} style={{ width: "100%", marginTop: 8 }} />}
          {uploadMessage && <p role="status">{uploadMessage}</p>}
        </div>
        <h2>Evidence records {selected ? `— ${[selected.make, selected.model].filter(Boolean).join(" ")}` : ""}</h2>
        {!evidence.length ? <p>No evidence records are available for this device.</p> : evidence.map(item => <article key={item.id} style={{ borderTop: "1px solid var(--border)", padding: "1rem 0" }}>
          <h3>{item.originalName}</h3>
          <p>{item.evidenceType} · {item.mimeType} · {Math.round(item.sizeBytes / 1024)} KB</p>
          <p>Received: {new Date(item.receivedAt || item.createdAt).toLocaleString()} · Evidence: {item.status} · Malware scan: {item.malwareScanStatus} · Legal hold: {item.legalHold ? "Active" : "None recorded"}</p>
          {item.malwareScan && <small style={{ display: "block" }}>Scanner: {item.malwareScan.provider || "—"} {item.malwareScan.version || ""} · Scanned: {item.malwareScan.scannedAt ? new Date(item.malwareScan.scannedAt).toLocaleString() : "not completed"}{item.malwareScan.detection ? ` · Detection: ${item.malwareScan.detection}` : ""}{item.malwareScan.failureReason ? ` · Failure: ${item.malwareScan.failureReason}` : ""}</small>}
          {item.retentionUntil && <small style={{ display: "block" }}>Retention until: {new Date(item.retentionUntil).toLocaleString()}</small>}
          {item.sha256 && <small style={{ display: "block", overflowWrap: "anywhere" }}>Server-recorded SHA-256: {item.sha256}</small>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn-secondary" onClick={() => selected && void verify(selected, item)}>Verify custody history</button>
            <button className="btn-secondary" onClick={() => selected && void downloadEvidence(selected, item)} disabled={item.status !== "available" || item.malwareScanStatus !== "clean"}>Download verified evidence</button>
            <button className="btn-secondary" onClick={() => selected && void exportManifest(selected, item)} disabled={item.status !== "available" || item.malwareScanStatus !== "clean"}>Export signed manifest</button>
            {(["admin", "super_admin"].includes((user as any)?.role || "")) && <>
              <button className="btn-secondary" onClick={() => selected && void toggleLegalHold(selected, item)}>{item.legalHold ? "Release legal hold" : "Apply legal hold"}</button>
              <button className="btn-secondary" onClick={() => selected && void rescanEvidence(selected, item)} disabled={item.status === "deleted" || item.status === "retention_pending"}>Rescan evidence</button>
            </>}
          </div>
          {verification[item.id] && <p role="status" style={{ overflowWrap: "anywhere" }}>{verification[item.id]}</p>}
          <h4>Custody timeline</h4>
          {(events[item.id] || []).map(event => <div key={`${item.id}-${event.sequence}`} style={{ padding: "0.5rem 0", borderTop: "1px solid var(--border)" }}>
            <strong>#{event.sequence} {event.action}</strong> · {event.actorRole} · {new Date(event.occurredAt).toLocaleString()}
            <small style={{ display: "block", overflowWrap: "anywhere" }}>Event hash: {event.eventHash}</small>
          </div>)}
          {!events[item.id]?.length && <p>No custody events are available for this record.</p>}
        </article>)}
      </section>
    </div>}
  </main>;
}
