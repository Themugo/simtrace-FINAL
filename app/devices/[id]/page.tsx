 "use client";
import { useEffect, useState, type FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";

interface DeviceDetail {
  _id: string;
  id: string;
  isOwner?: boolean;
  imei?: string;
  imeiMasked?: string;
  serialNumber?: string;
  make?: string;
  model?: string;
  category?: string;
  deviceName?: string;
  nickname?: string;
  status: string;
  ownershipVerificationStatus?: string;
  securityHold?: boolean;
  ownershipVerificationMethod?: string;
  ownershipVerifiedAt?: string;
  verificationRequests?: Array<{ id: string; method: string; status: string; submittedAt: string; reviewedAt?: string; rejectionReason?: string }>;
  ownershipHistory?: Array<{ action: string; method: string; occurredAt: string; note?: string }>;
  pendingTransfer?: { status: string; initiatedAt?: string; transferType?: string; recipientActionRequired?: boolean; ownerConfirmationRequired?: boolean; awaitingOwnerConfirmation?: boolean } | null;
  authorizedManagers?: Array<{ id: string; relationship: string; scopes: string[]; grantedAt: string; expiresAt?: string }>;
  createdAt?: string;
  updatedAt?: string;
}

const STATUS_COLOR: Record<string, string> = {
  active: "var(--emerald)", pending_verification: "var(--amber)",
  ownership_transfer_pending: "var(--amber)", suspended: "var(--rose)",
  stolen: "var(--rose)", lost: "var(--rose)", recovered: "var(--sky)",
  removed: "var(--muted)", revoked: "var(--muted)",
};

export default function DeviceDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const id = String((params as any)?.id || "");
  const [device, setDevice] = useState<DeviceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [verificationMethod, setVerificationMethod] = useState("purchase_receipt");
  const [evidenceReference, setEvidenceReference] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const [transferType, setTransferType] = useState("gift");
  const [transferTermsAccepted, setTransferTermsAccepted] = useState(false);
  const [managerId, setManagerId] = useState("");
  const [managerRelationship, setManagerRelationship] = useState("family");
  const [organizationId, setOrganizationId] = useState("");
  const [managerScopes, setManagerScopes] = useState(["view"]);
  const [disputeReason, setDisputeReason] = useState("ownership_conflict");
  const [disputeDescription, setDisputeDescription] = useState("");
  const [myDisputes, setMyDisputes] = useState<Array<{ _id: string; reason: string; status: string; description: string; resolutionNote?: string; createdAt: string }>>([]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [result, disputes] = await Promise.all([
        api.deviceDetail(id),
        api.get("/api/devices/disputes/mine").catch(() => []),
      ]);
      setDevice(result);
      setMyDisputes(Array.isArray(disputes) ? disputes.filter((item: any) => String(item.deviceId) === id) : []);
    } catch (err: any) {
      setError(err?.message || "Unable to load this device.");
      setDevice(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!authLoading && !user) router.push("/login");
    if (user && id) void load();
  }, [user, authLoading, id]);

  async function submitVerification(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.post(`/api/devices/${id}/verification`, {
        method: verificationMethod,
        evidenceReference,
      });
      setEvidenceReference("");
      await load();
    } catch (err: any) {
      setError(err?.message || "Could not submit verification.");
    } finally { setSaving(false); }
  }

  async function requestTransfer(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.post(`/api/devices/${id}/transfers`, {
        toUserId: recipientId,
        transferType,
        termsAccepted: transferTermsAccepted,
      });
      setRecipientId("");
      await load();
    } catch (err: any) {
      setError(err?.message || "Could not initiate transfer.");
    } finally { setSaving(false); }
  }

  async function acceptTransfer() {
    if (!confirm("Accept ownership of this device?")) return;
    setSaving(true);
    try { await api.post(`/api/devices/${id}/transfers/accept`, {}); await load(); }
    catch (err: any) { setError(err?.message || "Could not accept transfer."); }
    finally { setSaving(false); }
  }

  async function cancelTransfer() {
    if (!confirm("Cancel the transfer request?")) return;
    setSaving(true);
    try { await api.post(`/api/devices/${id}/transfers/cancel`, {}); await load(); }
    catch (err: any) { setError(err?.message || "Could not cancel transfer."); }
    finally { setSaving(false); }
  }

  async function confirmTransfer() {
    if (!confirm("Confirm that you initiated this ownership transfer?")) return;
    setSaving(true);
    try { await api.post(`/api/devices/${id}/transfers/confirm`, {}); await load(); }
    catch (err: any) { setError(err?.message || "Could not confirm transfer."); }
    finally { setSaving(false); }
  }

  async function declineTransfer() {
    if (!confirm("Decline this device transfer?")) return;
    setSaving(true);
    try { await api.post(`/api/devices/${id}/transfers/decline`, {}); router.push("/devices"); }
    catch (err: any) { setError(err?.message || "Could not decline transfer."); }
    finally { setSaving(false); }
  }

  async function grantManager(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/api/devices/${id}/authorizations`, {
        userId: managerId,
        relationship: managerRelationship,
        organizationId: managerRelationship === "organization" ? organizationId : undefined,
        scopes: managerScopes,
      });
      setManagerId("");
      await load();
    } catch (err: any) { setError(err?.message || "Could not grant access."); }
    finally { setSaving(false); }
  }

  async function revokeManager(authorizationId: string) {
    if (!confirm("Revoke this device authorization?")) return;
    setSaving(true);
    try { await api.del(`/api/devices/${id}/authorizations/${authorizationId}`); await load(); }
    catch (err: any) { setError(err?.message || "Could not revoke authorization."); }
    finally { setSaving(false); }
  }

  async function submitDispute(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.post(`/api/devices/${id}/disputes`, { reason: disputeReason, description: disputeDescription });
      setDisputeDescription("");
      await load();
    } catch (err: any) { setError(err?.message || "Could not submit device dispute."); }
    finally { setSaving(false); }
  }

  async function removeDevice() {
    if (!confirm("Remove this device from your account? The ownership record will be retained for audit and conflict prevention.")) return;
    setSaving(true);
    try { await api.deleteDevice(id); router.push("/devices"); }
    catch (err: any) { setError(err?.message || "Could not remove device."); }
    finally { setSaving(false); }
  }

  if (loading || authLoading) return <div style={{ padding: "3rem", color: "var(--muted)" }}>Loading device…</div>;
  if (!device) return (
    <div className="card" style={{ maxWidth: 760, margin: "2rem auto" }}>
      <h2>Device unavailable</h2>
      <p className="text-muted">{error || "This device is not available to your account."}</p>
      <Link href="/devices">← Back to my devices</Link>
    </div>
  );

  const color = STATUS_COLOR[device.status] || "var(--muted)";
  const isTransferPending = device.status === "ownership_transfer_pending";
  const canTransfer = Boolean(device.isOwner && device.status === "active" && device.ownershipVerificationStatus === "verified" && !isTransferPending);

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div>
        <Link href="/devices" style={{ color: "var(--muted)", fontSize: "0.85rem" }}>← My Devices</Link>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", marginTop: "0.8rem" }}>
          <div>
            <h1 style={{ margin: 0 }}>{device.deviceName || [device.make, device.model].filter(Boolean).join(" ") || "Registered device"}</h1>
            <p className="text-muted" style={{ margin: "0.35rem 0" }}>{device.make || "Unknown manufacturer"} {device.model || ""} · {device.category || "device"}</p>
            <p style={{ fontFamily: "var(--mono)", color: "var(--muted)", fontSize: "0.85rem" }}>IMEI {device.imeiMasked || device.imei || "••••"}</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
            {device.isOwner && device.ownershipVerificationStatus === "verified" && ["active", "recovered"].includes(device.status) && <Link href="/recovery" className="btn-ghost" style={{ textDecoration: "none" }}>Report lost / stolen</Link>}
            <span style={{ background: `${color}22`, color, border: `1px solid ${color}55`, borderRadius: 20, padding: "4px 12px", fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase" }}>{device.status.replaceAll("_", " ")}</span>
          </div>
        </div>
      </div>

      {error && <div className="card" style={{ borderColor: "var(--rose)", color: "var(--rose)" }}>{error}</div>}
      {device.securityHold && <div className="card" role="alert" style={{ borderColor: "var(--rose)", background: "var(--rose)11" }}>
        <strong style={{ color: "var(--rose)" }}>Device security hold active</strong>
        <p className="text-muted">A dispute is under review. Ownership transfer and delegation changes are blocked until an authorized reviewer resolves it.</p>
      </div>}

      {myDisputes.length > 0 && <section className="card">
        <h2>Ownership and access dispute history</h2>
        {myDisputes.map(dispute => <div key={dispute._id} style={{ padding: "0.7rem", background: "var(--bg)", borderRadius: 8, marginTop: "0.6rem" }}>
          <strong>{dispute.reason.replaceAll("_", " ")} · {dispute.status.replaceAll("_", " ")}</strong>
          <p className="text-muted" style={{ margin: "0.35rem 0", fontSize: "0.85rem" }}>{dispute.description}</p>
          {dispute.resolutionNote && <p className="text-muted" style={{ margin: 0, fontSize: "0.8rem" }}>Resolution: {dispute.resolutionNote}</p>}
        </div>)}
      </section>}

      {isTransferPending && (
        <section className="card">
          <h2>Ownership transfer pending</h2>
          <p className="text-muted">Ownership does not change until the intended recipient accepts the transfer.</p>
          {device.pendingTransfer?.recipientActionRequired ? (
            <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
              <button className="btn-primary" disabled={saving} onClick={acceptTransfer}>Accept transfer</button>
              <button className="btn-ghost" disabled={saving} onClick={declineTransfer}>Decline transfer</button>
            </div>
          ) : (
            <div>
              {device.pendingTransfer?.ownerConfirmationRequired
                ? <button className="btn-primary" disabled={saving} onClick={confirmTransfer}>Confirm transfer</button>
                : device.pendingTransfer?.awaitingOwnerConfirmation
                  ? <p className="text-muted">Your acceptance is recorded; waiting for the current owner to confirm.</p>
                  : <p className="text-muted">Waiting for the recipient to respond.</p>}
              <button className="btn-ghost" disabled={saving} onClick={cancelTransfer}>Cancel transfer</button>
            </div>
          )}
        </section>
      )}

      <section className="card">
        <h2>Device and ownership status</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: "0.9rem", marginTop: "1rem" }}>
          {[
            ["Device status", device.status.replaceAll("_", " ")],
            ["Ownership verification", (device.ownershipVerificationStatus || "not_submitted").replaceAll("_", " ")],
            ["Authorization state", device.securityHold ? "Disputed / restricted" : device.ownershipVerificationStatus === "verified" ? "Verified owner" : "Registration only — not verified"],
            ["Verification method", device.ownershipVerificationMethod || "Not verified"],
            ["Registered", device.createdAt ? new Date(device.createdAt).toLocaleDateString("en-KE") : "—"],
            ["Verified on", device.ownershipVerifiedAt ? new Date(device.ownershipVerifiedAt).toLocaleDateString("en-KE") : "—"],
            ["Serial number", device.serialNumber || "Not provided"],
          ].map(([label, value]) => (
            <div key={label} style={{ background: "var(--bg)", borderRadius: 9, padding: "0.8rem" }}>
              <div style={{ fontSize: "0.7rem", color: "var(--muted)", textTransform: "uppercase" }}>{label}</div>
              <div style={{ marginTop: 4, color: "var(--text2)", fontWeight: 600, textTransform: "capitalize" }}>{value}</div>
            </div>
          ))}
        </div>
      </section>

      {device.isOwner && <section className="card">
        <h2>Ownership verification</h2>
        <p className="text-muted">Submitting a reference does not verify ownership. A reviewer must inspect the evidence and approve the request.</p>
        <p style={{ fontSize: "0.8rem", color: "var(--amber)", margin: "0.6rem 0" }}>Secure evidence upload is not configured in this deployment. Only enter a private evidence reference issued by an approved upload workflow. Do not paste a public URL or personal document content.</p>
        <form onSubmit={submitVerification} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: "0.75rem", alignItems: "end" }}>
          <div>
            <label className="label">Verification method</label>
            <select value={verificationMethod} onChange={e => setVerificationMethod(e.target.value)}>
              <option value="purchase_receipt">Purchase receipt</option>
              <option value="manufacturer">Manufacturer confirmation</option>
              <option value="carrier">Carrier confirmation</option>
              <option value="organization_assignment">Organization assignment</option>
              <option value="other">Other reviewed evidence</option>
            </select>
          </div>
          <div>
            <label className="label">Private evidence reference</label>
            <input required minLength={6} maxLength={500} value={evidenceReference} onChange={e => setEvidenceReference(e.target.value)} placeholder="storage:receipt:reference-id" />
          </div>
          <button className="btn-primary" disabled={saving || !evidenceReference.trim()}>Submit for review</button>
        </form>
        <div style={{ marginTop: "1rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          {(device.verificationRequests || []).map(item => (
            <div key={item.id} style={{ padding: "0.7rem", background: "var(--bg)", borderRadius: 8, display: "flex", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
              <span>{item.method.replaceAll("_", " ")}</span>
              <strong>{item.status.replaceAll("_", " ")}</strong>
              <span className="text-muted">{new Date(item.submittedAt).toLocaleString("en-KE")}</span>
            </div>
          ))}
        </div>
      </section>}

      <section className="card">
        <h2>Report an ownership or access dispute</h2>
        <p className="text-muted">A dispute places a security hold on sensitive device operations until an authorized reviewer resolves it. Submitting a report does not automatically change ownership.</p>
        <form onSubmit={submitDispute} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: "0.75rem", alignItems: "end" }}>
          <div>
            <label className="label">Dispute reason</label>
            <select value={disputeReason} onChange={e => setDisputeReason(e.target.value)}>
              <option value="ownership_conflict">Ownership conflict</option>
              <option value="unauthorized_access">Unauthorized access</option>
              <option value="lost_or_stolen">Lost or stolen device</option>
              <option value="incorrect_transfer">Incorrect transfer</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            <label className="label">Explain the dispute</label>
            <textarea required minLength={20} maxLength={2000} value={disputeDescription} onChange={e => setDisputeDescription(e.target.value)} rows={3} placeholder="Describe the issue and why the device needs review." />
          </div>
          <button className="btn-primary" disabled={saving || device.securityHold || !disputeDescription.trim()}>Submit dispute</button>
        </form>
      </section>

      {device.isOwner && <section className="card">
        <h2>Ownership transfer</h2>
        <p className="text-muted">Only an active, verified owner can initiate a transfer. The recipient must accept before ownership changes.</p>
        <form onSubmit={requestTransfer} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: "0.75rem", alignItems: "end" }}>
          <div>
            <label className="label">Recipient account ID</label>
            <input required value={recipientId} onChange={e => setRecipientId(e.target.value)} placeholder="Existing account ID" />
          </div>
          <div>
            <label className="label">Transfer type</label>
            <select value={transferType} onChange={e => setTransferType(e.target.value)}>
              <option value="gift">Gift</option>
              <option value="sale">Sale</option>
              <option value="inheritance">Inheritance</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", gridColumn: "1 / -1" }}>
            <input type="checkbox" checked={transferTermsAccepted} onChange={e => setTransferTermsAccepted(e.target.checked)} />
            <span className="text-muted" style={{ fontSize: "0.8rem" }}>I confirm I am authorized to transfer this device and understand ownership changes only after the recipient accepts.</span>
          </div>
          <button className="btn-primary" disabled={saving || !canTransfer || !transferTermsAccepted}>Request transfer</button>
        </form>
      </section>}

      {device.isOwner && <section className="card">
        <h2>Authorized managers</h2>
        <p className="text-muted">Delegated access is separate from ownership and can be revoked at any time.</p>
        <form onSubmit={grantManager} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: "0.75rem", alignItems: "end" }}>
          <div>
            <label className="label">Account ID</label>
            <input required value={managerId} onChange={e => setManagerId(e.target.value)} placeholder="Existing account ID" />
          </div>
          <div>
            <label className="label">Relationship</label>
            <select value={managerRelationship} onChange={e => setManagerRelationship(e.target.value)}>
              <option value="family">Family</option>
              <option value="organization">Organization</option>
              <option value="caregiver">Caregiver</option>
              <option value="other">Other</option>
            </select>
          </div>
          {managerRelationship === "organization" && (
            <div>
              <label className="label">Organization ID</label>
              <input required value={organizationId} onChange={e => setOrganizationId(e.target.value)} placeholder="Active organization ID" />
            </div>
          )}
          <div>
            <label className="label">Access scope</label>
            <select value={managerScopes[0]} onChange={e => setManagerScopes([e.target.value])}>
              <option value="view">View only</option>
              <option value="manage">Manage device details</option>
            </select>
          </div>
          <button className="btn-primary" disabled={saving}>Grant access</button>
        </form>
        <div style={{ marginTop: "1rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          {(device.authorizedManagers || []).map(manager => (
            <div key={manager.id} style={{ background: "var(--bg)", borderRadius: 8, padding: "0.7rem", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              <span>{manager.relationship} · {manager.scopes.join(", ")}</span>
              <button className="btn-ghost" disabled={saving} onClick={() => revokeManager(manager.id)}>Revoke</button>
            </div>
          ))}
          {!device.authorizedManagers?.length && <p className="text-muted">No active delegated managers.</p>}
        </div>
      </section>}

      <section className="card">
        <h2>Ownership history</h2>
        {(device.ownershipHistory || []).length ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", marginTop: "0.75rem" }}>
            {device.ownershipHistory!.map((entry, index) => (
              <div key={`${entry.action}-${index}`} style={{ background: "var(--bg)", borderRadius: 8, padding: "0.7rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
                  <strong>{entry.action.replaceAll("_", " ")}</strong>
                  <span className="text-muted">{new Date(entry.occurredAt).toLocaleString("en-KE")}</span>
                </div>
                <div className="text-muted" style={{ fontSize: "0.8rem" }}>{entry.method.replaceAll("_", " ")}</div>
                {entry.note && <p className="text-muted">{entry.note}</p>}
              </div>
            ))}
          </div>
        ) : <p className="text-muted">No ownership changes recorded.</p>}
      </section>

      {device.isOwner && <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button className="btn-ghost" disabled={saving || isTransferPending} onClick={removeDevice}>Remove device from my account</button>
      </div>}
    </div>
  );
}
