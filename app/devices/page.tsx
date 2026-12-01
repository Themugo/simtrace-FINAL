"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import PersonalAccountNav from "../../components/PersonalAccountNav";

const STATUS_COLOR: Record<string, string> = { active: "var(--emerald)", pending_verification: "var(--amber)", ownership_transfer_pending: "var(--amber)", suspended: "var(--rose)", stolen: "var(--rose)", lost: "var(--rose)", recovered: "var(--sky)", blacklisted: "var(--amber)", removed: "var(--muted)" };
const STATUS_ICON: Record<string, string> = { active: "✅", pending_verification: "🕒", ownership_transfer_pending: "🔁", stolen: "🚨", lost: "🚨", blacklisted: "⛔", recovered: "✔️", suspended: "⏸️" };

interface Device {
  _id: string;
  imei: string;
  make?: string;
  model?: string;
  serialNumber?: string;
  status: string;
  ownershipVerificationStatus?: string;
  lastSeen?: string;
  deviceName?: string;
}

interface PendingTransfer {
  transferId: string;
  status: string;
  initiatedAt: string;
  transferType: string;
  device: Device;
}

interface DeviceLimit {
  slotsUsed: number;
  totalAllowed: number;
  slotsRemaining: number;
  canAdd: boolean;
  plan: string;
}

export default function DevicesPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [devices,    setDevices]    = useState<Device[]>([]);
  const [pendingTransfers, setPendingTransfers] = useState<PendingTransfer[]>([]);
  const [transferBusy, setTransferBusy] = useState(false);
  const [loading,    setLoading]    = useState(true);
  const [deviceLoadError, setDeviceLoadError] = useState("");
  const [showForm,   setShowForm]   = useState(false);
  const [limit,      setLimit]      = useState<DeviceLimit | null>(null);
  const [form,       setForm]       = useState({ imei: "", make: "", model: "", serialNumber: "" });
  const [formErr,    setFormErr]    = useState("");
  const [saving,     setSaving]     = useState(false);

  useEffect(() => {
    if (!authLoading && !user) { router.push("/login"); return; }
    if (user) { fetchDevices(); fetchLimit(); }
  }, [user, authLoading]);

  async function fetchDevices() {
    setDeviceLoadError("");
    try {
      setDevices(await api.myDevices());
      const transfers = await api.get("/api/devices/transfers/pending");
      setPendingTransfers(Array.isArray(transfers) ? transfers : []);
    } catch (err: any) { setDeviceLoadError(err?.message || "Device records are temporarily unavailable."); }
    finally { setLoading(false); }
  }

  async function respondToTransfer(transfer: PendingTransfer, action: "accept" | "decline") {
    if (!confirm(action === "accept" ? "Accept ownership of this device?" : "Decline this device transfer?")) return;
    setTransferBusy(true);
    try {
      await api.post(`/api/devices/${transfer.device._id}/transfers/${action}`, {});
      await fetchDevices();
    } catch (err: any) {
      alert(err?.message || `Could not ${action} transfer.`);
    } finally { setTransferBusy(false); }
  }

  async function fetchLimit() {
    try { setLimit(await api.get("/api/billing/device-limit")); }
    catch { /* silent */ }
  }

  async function registerDevice(e: React.FormEvent) {
    e.preventDefault();
    setFormErr(""); setSaving(true);
    try {
      await api.registerDevice(form);
      setShowForm(false);
      setForm({ imei: "", make: "", model: "", serialNumber: "" });
      await fetchDevices();
      await fetchLimit();
    } catch (err: any) {
      if (err.status === 402) {
        setFormErr(`Device limit reached. ${err.message}`);
      } else {
        setFormErr(err.message);
      }
    }
    finally { setSaving(false); }
  }

  async function deleteDevice(id: string) {
    if (!confirm("Remove this device from your account?")) return;
    try { await api.deleteDevice(id); setDevices(d => d.filter(x => x._id !== id)); await fetchLimit(); }
    catch (err: any) { alert(err.message); }
  }

  if (loading || authLoading) return <p className="text-muted" style={{ paddingTop: "2rem" }}>Loading…</p>;

  const atLimit = limit && !limit.canAdd;

  return (
    <div>
      <PersonalAccountNav />
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.5rem", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h1 style={{ marginBottom: "0.15rem" }}>My Devices</h1>
          <p style={{ color: "var(--emerald)", fontSize: "0.82rem", fontWeight: 600, marginBottom: "0.2rem" }}>
            🎁 Policy: 1 Free Device Slot Per User Account
          </p>
          {limit && (
            <p className="text-muted">
              {limit.slotsUsed} / {limit.totalAllowed} slots used
              {limit.slotsRemaining > 0
                ? <span style={{ color: "var(--emerald)", marginLeft: 6 }}>· {limit.slotsRemaining} remaining</span>
                : <span style={{ color: "var(--amber)", marginLeft: 6 }}>· Free limit reached ($2 fee for extra device)</span>
              }
              <span style={{ marginLeft: 8, background: "var(--surface)", padding: "1px 8px", borderRadius: 20, fontSize: "0.72rem", color: "var(--muted)", textTransform: "capitalize" }}>{limit.plan} plan</span>
            </p>
          )}
        </div>
        <div style={{ display: "flex", gap: "0.6rem" }}>
          {atLimit && (
            <Link href="/pricing" style={{ background: "var(--amber)22", border: "1px solid var(--amber)55", color: "var(--amber)", borderRadius: 9, padding: "7px 14px", fontSize: "0.82rem", fontWeight: 600, textDecoration: "none" }}>
              ⚡ Buy Slot ($2/mo) / Upgrade
            </Link>
          )}
          <Link href="/devices/security" className="btn-ghost" style={{ textDecoration: "none" }}>Device security</Link>
          <Link href="/devices/enroll" className="btn-ghost" style={{ textDecoration: "none" }}>Enroll this device</Link>
          <button className={atLimit ? "btn-ghost" : "btn-primary"} onClick={() => setShowForm(s => !s)} disabled={(atLimit ?? false) && !showForm}>
            {showForm ? "Cancel" : atLimit ? "+ Add Additional Device ($2 Fee)" : "+ Register Device (1 Free)"}
          </button>
        </div>
      </div>

      {/* Incoming ownership transfers */}
      {pendingTransfers.length > 0 && (
        <div className="card" style={{ marginBottom: "1.25rem", borderColor: "var(--amber)66" }}>
          <h3 style={{ marginBottom: "0.75rem" }}>Incoming device transfers</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {pendingTransfers.map((transfer) => (
              <div key={transfer.transferId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem", padding: "0.75rem", background: "var(--bg)", borderRadius: 9 }}>
                <div>
                  <strong>{transfer.device.deviceName || `${transfer.device.make || ""} ${transfer.device.model || "Device"}`}</strong>
                  <div className="text-muted" style={{ fontSize: "0.78rem" }}>IMEI ending {String(transfer.device.imei || "").slice(-4)} · {transfer.transferType} · {new Date(transfer.initiatedAt).toLocaleDateString("en-KE")}</div>
                  <Link href={`/devices/${transfer.device._id}`} style={{ fontSize: "0.8rem", color: "var(--sky)" }}>Review details</Link>
                </div>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <button className="btn-primary" disabled={transferBusy} onClick={() => respondToTransfer(transfer, "accept")}>Accept</button>
                  <button className="btn-ghost" disabled={transferBusy} onClick={() => respondToTransfer(transfer, "decline")}>Decline</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Policy Banner */}
      {devices.length >= 1 && (
        <div style={{ background: "var(--surface)", border: "1px solid var(--amber)44", borderRadius: 12, padding: "0.85rem 1.1rem", marginBottom: "1.25rem", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem" }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--amber)", display: "flex", alignItems: "center", gap: 6 }}>
              <span>ℹ️</span> Additional Device Pricing (System Admin Fee)
            </div>
            <div style={{ fontSize: "0.8rem", color: "var(--text2)", marginTop: 2 }}>
              Your 1st device is 100% free. Registering additional devices incurs a <strong>$2.00 / KES 260 monthly fee</strong> set by System Admin.
            </div>
          </div>
          <Link href="/pricing" className="btn-ghost" style={{ fontSize: "0.78rem", padding: "5px 12px", textDecoration: "none" }}>
            View Fee Details →
          </Link>
        </div>
      )}

      {/* Register form */}
      {showForm && (
        <div className="card" style={{ marginBottom: "1.25rem", borderColor: "var(--sky)44" }}>
          <h3 style={{ marginBottom: "1rem" }}>Register new device</h3>
          <form onSubmit={registerDevice} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px,1fr))", gap: "0.85rem", alignItems: "end" }}>
            <div>
              <label className="label">IMEI * <span style={{ color: "var(--dim)", fontWeight: 400 }}>(dial *#06#)</span></label>
              <input required placeholder="356938035643809" inputMode="numeric" maxLength={17}
                value={form.imei} onChange={e => setForm(p => ({ ...p, imei: e.target.value }))} />
            </div>
            <div>
              <label className="label">Make</label>
              <input placeholder="Samsung / Apple…" value={form.make} onChange={e => setForm(p => ({ ...p, make: e.target.value }))} />
            </div>
            <div>
              <label className="label">Model</label>
              <input placeholder="Galaxy S24 / iPhone 15…" value={form.model} onChange={e => setForm(p => ({ ...p, model: e.target.value }))} />
            </div>
            <div>
              <label className="label">Serial number</label>
              <input placeholder="Optional" value={form.serialNumber} onChange={e => setForm(p => ({ ...p, serialNumber: e.target.value }))} />
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              {formErr && <p className="error" style={{ marginBottom: "0.6rem" }}>{formErr}</p>}
              <button type="submit" className="btn-primary" disabled={saving}>{saving ? "Registering…" : "Register Device"}</button>
            </div>
          </form>
        </div>
      )}

      {/* Device list */}
      {deviceLoadError ? (
        <div className="card" role="alert" style={{ padding: "1.25rem" }}><strong>Could not load your device records.</strong><p className="text-muted">{deviceLoadError} This does not mean your account has no registered devices.</p><button className="btn-primary" onClick={() => void fetchDevices()}>Retry</button></div>
      ) : devices.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: "3rem" }}>
          <div style={{ fontSize: "2.5rem", marginBottom: "0.75rem" }}>📱</div>
          <h3 style={{ marginBottom: "0.4rem" }}>No devices yet</h3>
          <p className="text-muted" style={{ marginBottom: "1.25rem" }}>Register your device, then submit ownership evidence for review.</p>
          <button className="btn-primary" onClick={() => setShowForm(true)}>+ Register Device</button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
          {devices.map(d => (
            <div key={d._id} className="card" style={{ display: "flex", alignItems: "center", gap: "1rem", flexWrap: "wrap", borderLeft: `3px solid ${STATUS_COLOR[d.status] || "var(--muted)"}` }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: STATUS_COLOR[d.status] + "22", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.3rem", flexShrink: 0 }}>
                {STATUS_ICON[d.status] || "📱"}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{d.make || "?"} {d.model || "Unknown device"}</div>
                <div style={{ fontFamily: "var(--mono)", fontSize: "0.8rem", color: "var(--muted)" }}>IMEI ending {String(d.imei || "").slice(-4).replace(/[^0-9]/g, "")}</div>
                {d.ownershipVerificationStatus && <div style={{ fontSize: "0.72rem", color: "var(--dim)" }}>Ownership: {d.ownershipVerificationStatus.replaceAll("_", " ")}</div>}
                {d.lastSeen && <div style={{ fontSize: "0.72rem", color: "var(--dim)" }}>Last seen: {new Date(d.lastSeen).toLocaleString("en-KE")}</div>}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexShrink: 0, flexWrap: "wrap" }}>
                <span style={{ background: STATUS_COLOR[d.status] + "22", color: STATUS_COLOR[d.status], padding: "2px 10px", borderRadius: 20, fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>
                  {d.status}
                </span>
                <Link href={`/devices/${d._id}`} style={{ fontSize: "0.8rem", color: "var(--sky)" }}>Details →</Link>
                <Link href={`/imei?q=${d.imei}`} style={{ fontSize: "0.8rem", color: "var(--dim)" }}>Check IMEI</Link>
                {d.status === "active" && (
                  <Link href={`/report?imei=${d.imei}`} style={{ fontSize: "0.8rem", color: "var(--rose)" }}>Report stolen</Link>
                )}
                <button onClick={() => deleteDevice(d._id)} style={{ background: "transparent", border: "none", color: "var(--dim)", fontSize: "0.8rem", cursor: "pointer", padding: "2px 4px" }}>✕ Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Forensic SDK Integration Banner */}
      <div className="card" style={{ marginTop: "1.5rem", background: "linear-gradient(135deg, rgba(14, 165, 233, 0.08) 0%, rgba(168, 85, 247, 0.08) 100%)", borderColor: "rgba(56, 189, 248, 0.3)", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: "0.92rem", color: "#f8fafc", display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span style={{ color: "#38bdf8" }}>⚡</span> Embed SIMTRACE Forensic SDK in Mobile & OEM Firmware
          </div>
          <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: 4 }}>
            Sub-second SIM swap detection, hardware enclave binding, baseband listeners & court-admissible evidence capture.
          </div>
        </div>
        <Link href="/sdk" className="btn-primary" style={{ fontSize: "0.82rem", padding: "0.55rem 1rem", textDecoration: "none" }}>
          View Forensic SDK Guide →
        </Link>
      </div>

    </div>
  );
}
