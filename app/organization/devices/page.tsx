"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../../lib/auth";
import { Pill } from "../../../components/enrollment/EnrollmentStatusView";
import { enrollmentApi, imeiFormatHint } from "../../../lib/enrollment/api";
import "../../devices/enrollment.css";

const CHANNELS = [
  { id: "android_enterprise_fully_managed", label: "Android Enterprise — fully managed (company-owned)", declarations: ["organization_owned", "third_party_leased"] },
  { id: "android_enterprise_corporate_work_profile", label: "Android Enterprise — work profile on company-owned device", declarations: ["organization_owned", "third_party_leased"] },
  { id: "android_enterprise_work_profile", label: "Android Enterprise — work profile on personal device (BYOD)", declarations: ["employee_owned"] },
  { id: "apple_ade_supervised", label: "Apple Automated Device Enrollment — supervised", declarations: ["organization_owned", "third_party_leased"] },
  { id: "apple_mdm_device_enrollment", label: "Apple MDM — device enrollment", declarations: ["organization_owned", "third_party_leased"] },
  { id: "apple_mdm_user_enrollment", label: "Apple MDM — user enrollment (BYOD)", declarations: ["employee_owned"] },
];
const DECLARATIONS = [
  { id: "organization_owned", label: "Organisation-owned" },
  { id: "third_party_leased", label: "Leased from a third party" },
  { id: "employee_owned", label: "Employee-owned (personal device)" },
];
const STEPS = ["Organisation", "Administrator", "Method", "Management", "Assignment", "Policy", "Compliance", "Result"];

export default function OrganizationDevicesPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [orgs, setOrgs] = useState<any[]>([]);
  const [orgId, setOrgId] = useState("");
  const [dash, setDash] = useState<any>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [policy, setPolicy] = useState({ requireIntegrity: true, minAppVersion: "", minAndroid: "", minIos: "", allowedChannels: [] as string[] });
  const [form, setForm] = useState({ imei: "", ownershipDeclaration: "organization_owned", managementChannel: "", assignedUserId: "", make: "", model: "", deviceName: "" });

  useEffect(() => {
    if (!loading && !user) { router.push("/login"); return; }
    if (user) enrollmentApi.myOrganizations().then((list) => { setOrgs(list); if (list.length === 1) void select(list[0].id); }).catch((e) => setError(e.message));
  }, [user, loading]);

  async function select(id: string) {
    setOrgId(id); setError(""); setInfo(""); setDash(null);
    if (!id) return;
    try {
      const data: any = await enrollmentApi.orgDashboard(id);
      setDash(data);
      if (data.policy) setPolicy({
        requireIntegrity: data.policy.requireIntegrity, minAppVersion: data.policy.minAppVersion || "", minAndroid: data.policy.minOsVersion?.android || "",
        minIos: data.policy.minOsVersion?.ios || "", allowedChannels: data.policy.allowedChannels,
      });
    } catch (e: any) { setError(e.message); }
  }

  async function act(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(""); setInfo("");
    try { await action(); setInfo(success); await select(orgId); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }

  const org = orgs.find((o) => o.id === orgId);
  const channelOptions = CHANNELS.filter((c) => c.declarations.includes(form.ownershipDeclaration) && (dash?.policy?.allowedChannels ?? []).includes(c.id));
  const stepIndex = !orgId ? 0 : !dash ? 1 : !dash.policy ? 5 : dash.devices.length === 0 ? 2 : 7;

  return <div className="simtrace-enrollment">
    <header className="en-hero">
      <span className="en-kicker">Organisation workspace · managed devices</span>
      <h1>Enterprise device enrollment</h1>
      <p>Enroll organisation-managed devices through an approved Android Enterprise or Apple MDM channel. Management authority is recorded separately from personal ownership — enrolling a device never makes the organisation its personal owner.</p>
    </header>
    <ol className="en-steps" aria-label="Enterprise enrollment progress">{STEPS.map((s, i) => <li key={s} className={i === stepIndex ? "is-current" : i < stepIndex ? "is-done" : ""}>{i + 1}. {s}</li>)}</ol>
    {error && <div className="en-notice danger" role="alert">{error}</div>}
    {info && <div className="en-notice" role="status">{info}</div>}

    <div className="en-grid" style={{ marginBottom: 14 }}>
      <section className="en-card">
        <h2>1. Organisation</h2>
        {orgs.length === 0 ? <p className="en-muted">Your account is not an active member of any organisation.</p> :
          <div className="en-field"><label htmlFor="org-select">Organisation</label>
            <select id="org-select" value={orgId} onChange={(e) => select(e.target.value)}>
              <option value="">Select…</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}{o.verified ? "" : " (not verified)"}</option>)}
            </select></div>}
        {org && <div className="en-row">
          <Pill tone={org.verified ? "ok" : "warn"}>{org.verified ? "identity verified" : "verification pending"}</Pill>
          <Pill tone={org.canManageDevices ? "info" : "neutral"}>2. {org.canManageDevices ? `authorised: ${org.role.replace(/_/g, " ")}` : "not a device administrator"}</Pill>
        </div>}
        {org && !org.verified && <div className="en-notice warn">Unverified organisations cannot enroll managed devices. Complete organisation verification first.</div>}
      </section>

      {dash && <section className="en-card">
        <h2>4. Management integrations</h2>
        {dash.managementIntegrations.length === 0
          ? <div className="en-notice warn">No MDM/EMM provider integration is configured. Devices can be recorded, but none can reach L4 until a provider sends signed management evidence.</div>
          : <p>Configured providers: {dash.managementIntegrations.join(", ")} <Pill tone="warn">configured · not certified</Pill></p>}
        <p className="en-muted">Administrator declarations are kept for audit only and never count as management evidence.</p>
      </section>}
    </div>

    {dash && <section className="en-card" style={{ marginBottom: 14 }}>
      <h2>6. Enrollment policy {dash.policy && <Pill tone="neutral">v{dash.policy.version}</Pill>}</h2>
      <div className="en-grid">
        <div className="en-field"><label htmlFor="p-app">Minimum SIMTRACE app version</label><input id="p-app" value={policy.minAppVersion} onChange={(e) => setPolicy({ ...policy, minAppVersion: e.target.value })} placeholder="e.g. 2.4.0" /></div>
        <div className="en-field"><label htmlFor="p-and">Minimum Android version</label><input id="p-and" value={policy.minAndroid} onChange={(e) => setPolicy({ ...policy, minAndroid: e.target.value })} placeholder="e.g. 13" /></div>
        <div className="en-field"><label htmlFor="p-ios">Minimum iOS version</label><input id="p-ios" value={policy.minIos} onChange={(e) => setPolicy({ ...policy, minIos: e.target.value })} placeholder="e.g. 17.0" /></div>
      </div>
      <label className="en-row" style={{ margin: "6px 0 10px" }}><input type="checkbox" checked={policy.requireIntegrity} onChange={(e) => setPolicy({ ...policy, requireIntegrity: e.target.checked })} /> Require verified platform integrity</label>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="en-muted" style={{ marginBottom: 6 }}>3. Approved enrollment channels</legend>
        {CHANNELS.map((c) => <label key={c.id} className="en-row" style={{ marginBottom: 6, fontSize: ".88rem" }}>
          <input type="checkbox" checked={policy.allowedChannels.includes(c.id)} onChange={(e) => setPolicy({ ...policy, allowedChannels: e.target.checked ? [...policy.allowedChannels, c.id] : policy.allowedChannels.filter((x) => x !== c.id) })} /> {c.label}
        </label>)}
      </fieldset>
      <div className="en-row"><button className="en-btn" disabled={busy || policy.allowedChannels.length === 0} onClick={() => act(() => enrollmentApi.setPolicy(orgId, {
        requireIntegrity: policy.requireIntegrity, allowedChannels: policy.allowedChannels,
        ...(policy.minAppVersion ? { minAppVersion: policy.minAppVersion } : {}),
        minOsVersion: { ...(policy.minAndroid ? { android: policy.minAndroid } : {}), ...(policy.minIos ? { ios: policy.minIos } : {}) },
      }), "Policy saved.")}>Save policy</button></div>
    </section>}

    {dash?.policy && <section className="en-card" style={{ marginBottom: 14 }}>
      <h2>3–5. Enroll a managed device</h2>
      <div className="en-grid">
        <div className="en-field"><label htmlFor="d-own">Ownership</label><select id="d-own" value={form.ownershipDeclaration} onChange={(e) => setForm({ ...form, ownershipDeclaration: e.target.value, managementChannel: "" })}>{DECLARATIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></div>
        <div className="en-field"><label htmlFor="d-ch">Enrollment method</label><select id="d-ch" value={form.managementChannel} onChange={(e) => setForm({ ...form, managementChannel: e.target.value })}><option value="">Select…</option>{channelOptions.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
        <div className="en-field"><label htmlFor="d-imei">IMEI</label><input id="d-imei" inputMode="numeric" value={form.imei} onChange={(e) => setForm({ ...form, imei: e.target.value })} /><span className="en-muted">{form.imei ? imeiFormatHint(form.imei).message : "Organisation-supplied; recorded with provenance, not network-verified."}</span></div>
        <div className="en-field"><label htmlFor="d-user">Assign to member (account id)</label><input id="d-user" value={form.assignedUserId} onChange={(e) => setForm({ ...form, assignedUserId: e.target.value })} placeholder={form.ownershipDeclaration === "employee_owned" ? "Required: the owning employee" : "Optional"} /></div>
        <div className="en-field"><label htmlFor="d-make">Make</label><input id="d-make" value={form.make} onChange={(e) => setForm({ ...form, make: e.target.value })} /></div>
        <div className="en-field"><label htmlFor="d-model">Model</label><input id="d-model" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} /></div>
      </div>
      {form.ownershipDeclaration === "employee_owned" && <div className="en-notice">Personal devices stay owned by the employee. The employee must already have registered the device in their own SIMTRACE account, and accept the assignment from the SIMTRACE app.</div>}
      <div className="en-row"><button className="en-btn" disabled={busy || !form.managementChannel || !imeiFormatHint(form.imei).ok} onClick={() => act(() => enrollmentApi.enrollManaged(orgId, {
        imei: form.imei, ownershipDeclaration: form.ownershipDeclaration, managementChannel: form.managementChannel, idempotencyKey: `web-${crypto.randomUUID()}`,
        ...(form.assignedUserId ? { assignedUserId: form.assignedUserId } : {}), ...(form.make ? { make: form.make } : {}), ...(form.model ? { model: form.model } : {}),
      }), "Device recorded. It stays 'pending management' until signed evidence arrives from your MDM/EMM provider.")}>Enroll device</button></div>
    </section>}

    {dash && <section className="en-card" style={{ marginBottom: 14 }}>
      <h2>7. Managed devices & compliance</h2>
      <div className="en-row" style={{ marginBottom: 10 }}>
        <Pill tone="neutral">{dash.summary.current} current</Pill><Pill tone="ok">{dash.summary.compliant} compliant</Pill>
        <Pill tone={dash.summary.nonCompliant ? "warn" : "neutral"}>{dash.summary.nonCompliant} non-compliant</Pill><Pill tone="info">{dash.summary.l4} at L4</Pill>
      </div>
      {dash.devices.length === 0 ? <p className="en-muted">No managed devices yet.</p> : <div className="en-table-wrap"><table className="en-table">
        <thead><tr><th>Device</th><th>Ownership / channel</th><th>Assignment</th><th>Level</th><th>Compliance</th><th>Lifecycle</th></tr></thead>
        <tbody>{dash.devices.map((d: any) => <tr key={d.assignmentId}>
          <td>{d.device?.deviceName || [d.device?.make, d.device?.model].filter(Boolean).join(" ") || "Device"}<div className="en-mono en-muted">{d.assignmentId.slice(0, 8)}…</div></td>
          <td>{d.ownershipDeclaration.replace(/_/g, " ")}<div className="en-muted">{d.managementChannel.replace(/_/g, " ")}</div></td>
          <td><Pill tone={d.status === "active" ? "ok" : ["lost", "stolen", "management_revoked"].includes(d.status) ? "danger" : "warn"}>{d.status.replace(/_/g, " ")}</Pill><div className="en-muted">{d.assignedUserId ? `user ${d.assignedUserId.slice(-6)}` : "unassigned"} · {d.enrolledInstallation ? "app enrolled" : "app not enrolled"}</div></td>
          <td>{d.level}</td>
          <td>{d.compliance ? <><Pill tone={d.compliance.state === "compliant" ? "ok" : d.compliance.state === "non_compliant" ? "warn" : "neutral"}>{d.compliance.state.replace(/_/g, " ")}</Pill>
            <details><summary className="en-muted">checks</summary><ul className="en-req">{d.compliance.checks.map((c: any) => <li key={c.rule}><span>{c.passed ? "✓" : "✗"}</span><span>{c.rule.replace(/_/g, " ")}: {c.detail}</span></li>)}</ul></details></> : "—"}</td>
          <td>{d.isCurrent ? <select aria-label="Lifecycle action" defaultValue="" disabled={busy} onChange={(e) => { const action = e.target.value; e.target.value = ""; if (action && confirm(`Apply "${action.replace(/_/g, " ")}"? This is recorded in the assignment history.`)) void act(() => enrollmentApi.lifecycle(orgId, d.assignmentId, action), "Lifecycle updated."); }}>
            <option value="">Action…</option><option value="return">Return to organisation</option><option value="mark_lost">Mark lost</option><option value="mark_stolen">Mark stolen</option><option value="mark_found">Mark found</option><option value="revoke_management">Revoke management</option><option value="decommission">Decommission</option>
          </select> : <span className="en-muted">ended {d.assignmentEnd ? new Date(d.assignmentEnd).toLocaleDateString() : ""}</span>}</td>
        </tr>)}</tbody>
      </table></div>}
      <p className="en-muted" style={{ marginTop: 10 }}>SIMTRACE never wipes, locks or tracks managed devices from this page. Those actions belong to your MDM/EMM under your organisation's policy and legal authority.</p>
    </section>}

    {dash && dash.securityEvents.length > 0 && <section className="en-card">
      <h2>Organisation security events</h2>
      <ul className="en-req">{dash.securityEvents.map((e: any) => <li key={e.id}><span>!</span><span><Pill tone={["high", "critical"].includes(e.category) ? "danger" : e.category === "medium" ? "warn" : "neutral"}>{e.category}</Pill> {e.type.replace(/_/g, " ")} — {e.explanation}</span>
        <span className="en-detail">{e.resolutionState.replace(/_/g, " ")} · {new Date(e.occurredAt).toLocaleString()}
          {e.resolutionState === "open" && <> <button className="en-btn secondary" style={{ minHeight: 32, padding: "4px 10px" }} onClick={() => { const note = prompt("Resolution note (recorded in audit):"); if (note && note.length >= 3) void act(() => enrollmentApi.resolveOrgEvent(orgId, e.id, "resolved_benign", note), "Event resolved."); }}>Resolve as benign</button></>}</span></li>)}</ul>
    </section>}
  </div>;
}
