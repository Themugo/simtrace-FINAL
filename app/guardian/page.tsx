"use client";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useRouter } from "next/navigation";
import { useToast } from "../../components/ToastProvider";
import PersonalAccountNav from "../../components/PersonalAccountNav";

type Family = { _id: string; name: string; status: string };
type Membership = { _id: string; familyId: string; userId: string; role: string; status: string; permissions: string[] };
type Invitation = { _id: string; familyId: string; invitedBy: string; role: string; purpose: string; requestedPermissions: string[]; expiresAt: string; status?: string };
type FamilyMember = { id: string; userId: string; name: string; role: string; status: string; permissions: string[]; consentId?: string | null; consentSubjectUserId?: string | null; consentRecipientUserId?: string | null; consentStatus?: string; consentExpiresAt?: string | null };
type CheckIn = { _id: string; subjectUserId: string; title: string; expectedAt: string; status: string; gracePeriodMinutes: number };
type RelationshipCapacity = { guardians: { active: number; maximum: number; remaining: number }; dependants: { active: number; maximum: number; remaining: number } };

const PERMISSIONS = [
  ["receive_safety_alerts", "Receive safety alerts"],
  ["receive_checkin_alerts", "Receive check-in alerts"],
  ["request_checkin", "Request a safety check-in"],
  ["view_location", "View shared location"],
  ["manage_dependent_safety", "Manage dependent safety settings"],
  ["emergency_assistance", "Submit emergency reports on their behalf"],
] as const;

export default function GuardianPortalPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [families, setFamilies] = useState<Family[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [sentInvitations, setSentInvitations] = useState<Invitation[]>([]);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
  const [familyName, setFamilyName] = useState("");
  const [inviteeEmail, setInviteeEmail] = useState("");
  const [capacity, setCapacity] = useState<RelationshipCapacity | null>(null);
  const [inviteRole, setInviteRole] = useState("adult_member");
  const [relationship, setRelationship] = useState("");
  const [purpose, setPurpose] = useState("Family safety coordination and voluntary safety check-ins.");
  const [permissions, setPermissions] = useState<string[]>(["receive_safety_alerts", "receive_checkin_alerts"]);
  const [checkInTitle, setCheckInTitle] = useState("Safe arrival");
  const [checkInTime, setCheckInTime] = useState("");
  const [selectedFamily, setSelectedFamily] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [familyData, inviteData, capacityData] = await Promise.all([
        api.get("/api/family-safety/families"),
        api.get("/api/family-safety/invitations/pending"),
        api.get("/api/family-safety/relationships/capacity"),
      ]);
      setFamilies(familyData.families || []);
      setMemberships(familyData.memberships || []);
      setInvitations(inviteData.invitations || []);
      setCapacity(capacityData);
      if (!selectedFamily && familyData.families?.length) setSelectedFamily(String(familyData.families[0]._id));
    } catch (error: any) {
      toast?.add(error.message || "Could not load family safety data", "danger");
    }
  }

  useEffect(() => {
    if (!loading && !user) router.push("/login");
    else if (user) void load();
  }, [user, loading]);

  async function loadFamilyDetails(familyId = selectedFamily) {
    if (!familyId) return;
    const [memberData, checkInData, invitationData] = await Promise.all([
      api.get(`/api/family-safety/families/${familyId}/members`),
      api.get(`/api/family-safety/families/${familyId}/check-ins`),
      api.get(`/api/family-safety/families/${familyId}/invitations`).catch(() => ({ invitations: [] })),
    ]);
    setMembers(memberData.members || []);
    setCheckIns(checkInData.checkIns || []);
    setSentInvitations(invitationData.invitations || []);
  }

  useEffect(() => {
    if (!selectedFamily || !user) return;
    loadFamilyDetails(selectedFamily).catch((error: any) => toast?.add(error.message || "Could not load family details", "danger"));
  }, [selectedFamily, user]);

  async function run(action: () => Promise<any>, success: string) {
    setBusy(true);
    try { await action(); toast?.add(success, "success"); await load(); await loadFamilyDetails(); }
    catch (error: any) { toast?.add(error.message || "Action could not be completed", "danger"); }
    finally { setBusy(false); }
  }

  async function createFamily(e: FormEvent) {
    e.preventDefault();
    await run(() => api.post("/api/family-safety/families", { name: familyName }), "Family created");
    setFamilyName("");
  }

  async function invite(e: FormEvent) {
    e.preventDefault();
    if (!selectedFamily) return;
    await run(() => api.post(`/api/family-safety/families/${selectedFamily}/invitations`, {
      inviteeEmail: inviteeEmail.trim().toLowerCase(), role: inviteRole, relationship, purpose, permissions,
    }), "Invitation created. The recipient must sign in and explicitly accept.");
    setInviteeEmail("");
  }

  async function respond(id: string, decision: "accept" | "reject") {
    await run(() => api.post(`/api/family-safety/invitations/${id}/respond`, { decision, consentVersion: "1.0" }),
      decision === "accept" ? "Invitation response recorded" : "Invitation rejected");
  }

  async function revoke(id: string) {
    if (!window.confirm("Revoke this family relationship and terminate its active permissions?")) return;
    await run(() => api.post(`/api/family-safety/memberships/${id}/revoke`, {}), "Family relationship revoked");
  }

  async function scheduleCheckIn(e: FormEvent) {
    e.preventDefault();
    if (!selectedFamily || !checkInTime) return;
    await run(() => api.post(`/api/family-safety/families/${selectedFamily}/check-ins`, {
      subjectUserId: user?.id, title: checkInTitle, expectedAt: new Date(checkInTime).toISOString(), gracePeriodMinutes: 15,
    }), "Safety check-in scheduled");
  }

  async function confirmCheckIn(id: string) {
    await run(() => api.post(`/api/family-safety/check-ins/${id}/confirm`, {}), "Safety check-in confirmed");
  }

  async function acknowledgeCheckIn(id: string) {
    await run(() => api.post(`/api/family-safety/check-ins/${id}/acknowledge`, {}), "Safety alert acknowledged; further escalation cancelled");
  }

  async function updateConsentPermission(member: FamilyMember, permission: string, enabled: boolean) {
    if (!member.consentId || member.consentSubjectUserId !== user?.id) return;
    const current = member.permissions || [];
    const next = enabled ? [...new Set([...current, permission])] : current.filter((item) => item !== permission);
    await run(() => api.patch(`/api/family-safety/consents/${member.consentId}/permissions`, { permissions: next }),
      "Consent permissions updated");
  }

  async function revokeConsent(member: FamilyMember) {
    if (!member.consentId || member.consentSubjectUserId !== user?.id) return;
    if (!window.confirm("Revoke this consent? Any related family location sessions will be stopped and future access will be denied.")) return;
    await run(() => api.post(`/api/family-safety/consents/${member.consentId}/revoke`, {}), "Consent revoked and future access stopped");
  }

  async function updateMembershipPermission(member: FamilyMember, permission: string, enabled: boolean) {
    const current = member.permissions || [];
    const next = enabled ? [...new Set([...current, permission])] : current.filter((item) => item !== permission);
    await run(() => api.patch(`/api/family-safety/memberships/${member.id}/permissions`, { permissions: next }),
      "Your family membership permissions were updated");
  }

  async function reportSafeguarding() {
    const description = window.prompt("Describe the safeguarding concern (at least 20 characters):");
    if (!description) return;
    await run(() => api.post("/api/family-safety/safeguarding-reports", { familyId: selectedFamily || undefined, category: "other", description }),
      "Safeguarding report submitted");
  }

  if (loading || !user) return <div className="card">Loading family safety…</div>;

  const activeFamilyMemberships = memberships.filter((m) => m.status === "active");
  return <div style={{ display: "grid", gap: 16, maxWidth: 1120, margin: "0 auto", padding: "clamp(12px, 2vw, 24px)" }}>
    <PersonalAccountNav />
    <header className="card" style={{ display: "grid", gap: 10, padding: "clamp(18px, 3vw, 28px)", borderRadius: 18, background: "linear-gradient(135deg, var(--surface), var(--bg))" }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div><h1>Family Safety</h1><p className="text-muted">Transparent family relationships, explicit permissions and safety check-ins.</p></div>
        <span className="badge badge-info">Consent-led access</span>
      </div>
      <p className="text-muted" style={{ fontSize: 13 }}>An invitation never activates tracking. Each relationship requires the recipient's acceptance, and guardian/dependant relationships remain inactive until required safeguarding review is complete.</p>
    </header>

    <section className="card" style={{ display: "grid", gap: 12, padding: "clamp(16px, 2.5vw, 22px)", borderRadius: 16 }}>
      <h2>Create a family</h2>
      <form onSubmit={createFamily} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <input value={familyName} onChange={(e) => setFamilyName(e.target.value)} required minLength={2} maxLength={100} placeholder="Family name" style={{ flex: "1 1 220px" }} />
        <button className="btn-primary" disabled={busy}>Create family</button>
      </form>
      {families.length === 0 && <p className="text-muted">No family spaces yet. Create one to begin inviting people.</p>}
      {families.length > 0 && <label style={{ display: "grid", gap: 5 }}>Active family
        <select value={selectedFamily} onChange={(e) => setSelectedFamily(e.target.value)}>
          {families.map((f) => <option key={f._id} value={f._id}>{f.name}</option>)}
        </select>
      </label>}
    </section>

    <section className="card" style={{ display: "grid", gap: 12, padding: "clamp(16px, 2.5vw, 22px)", borderRadius: 16 }}>
      <h2>Invite someone you trust</h2>
      <p className="text-muted" style={{ fontSize: 13 }}>Enter the email address associated with their SIMTRACE account. We will not reveal whether an address is registered. The recipient must sign in and accept.</p>
      {capacity && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10 }}>
        <div style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 10, padding: 12 }}><strong>Guardians for you</strong><div style={{ fontSize: 22, fontWeight: 750 }}>{capacity.guardians.active} / 2</div><small className="text-muted">{capacity.guardians.remaining} active slot(s) remaining</small></div>
        <div style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 10, padding: 12 }}><strong>Dependants you guard</strong><div style={{ fontSize: 22, fontWeight: 750 }}>{capacity.dependants.active} / 2</div><small className="text-muted">{capacity.dependants.remaining} active slot(s) remaining</small></div>
      </div>}
      <form onSubmit={invite} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 10 }}>
        <input type="email" autoComplete="email" value={inviteeEmail} onChange={(e) => setInviteeEmail(e.target.value)} placeholder="Registered account email" required />
        <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
          <option value="adult_member">Adult family member</option><option value="guardian">Guardian (review required)</option><option value="dependent">Dependent (review required)</option><option value="trusted_contact">Trusted contact</option>
        </select>
        <input value={relationship} onChange={(e) => setRelationship(e.target.value)} placeholder="Relationship (optional)" maxLength={60} />
        <input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Purpose of sharing" minLength={10} maxLength={300} required />
        <div style={{ gridColumn: "1 / -1", display: "flex", flexWrap: "wrap", gap: 12 }}>
          {PERMISSIONS.map(([value, label]) => <label key={value} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
            <input type="checkbox" checked={permissions.includes(value)} onChange={(e) => setPermissions((old) => e.target.checked ? [...old, value] : old.filter((x) => x !== value))} />{label}
          </label>)}
        </div>
        <button className="btn-primary" disabled={busy || !selectedFamily}>Send invitation</button>
      </form>
    </section>

    <section className="card" style={{ display: "grid", gap: 12, padding: "clamp(16px, 2.5vw, 22px)", borderRadius: 16 }}>
      <h2>Pending invitations ({invitations.length})</h2>
      {invitations.length === 0 ? <p className="text-muted">No invitations waiting for your response.</p> : invitations.map((item) => <div key={item._id} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: 12, border: "1px solid var(--border)", borderRadius: 10 }}>
        <div><strong>{item.role.replace("_", " ")}</strong><p className="text-muted">{item.purpose}</p><small className="text-muted">Expires {new Date(item.expiresAt).toLocaleString()}</small></div>
        <div style={{ display: "flex", gap: 8 }}><button className="btn-primary" disabled={busy} onClick={() => void respond(item._id, "accept")}>Review & accept</button><button className="btn-ghost" disabled={busy} onClick={() => void respond(item._id, "reject")}>Reject</button></div>
      </div>)}
    </section>

    <section className="card" style={{ display: "grid", gap: 12, padding: "clamp(16px, 2.5vw, 22px)", borderRadius: 16 }}>
      <h2>Family relationships</h2>
      {memberships.length === 0 ? <p className="text-muted">No family relationships are associated with this account.</p> : memberships.map((membership) => <div key={membership._id} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", borderBottom: "1px solid var(--border)", padding: "10px 0" }}>
        <div><strong>{membership.role.replace("_", " ")}</strong><p className="text-muted">Relationship status: {membership.status}</p><small className="text-muted">{membership.permissions.length ? membership.permissions.join(", ") : "No active permissions"}</small></div>
        {membership.userId !== user.id && membership.role !== "owner" && <button className="btn-ghost" disabled={busy || membership.status === "revoked"} onClick={() => void revoke(membership._id)}>Revoke relationship</button>}
        {membership.status === "pending_review" && <span className="badge badge-warn">Safeguarding review required</span>}
      </div>)}
    </section>

    <section className="card" style={{ display: "grid", gap: 12, padding: "clamp(16px, 2.5vw, 22px)", borderRadius: 16 }}>
      <h2>Family members ({members.length})</h2>
      {members.length === 0 ? <p className="text-muted">Select a family to view its member and permission status.</p> : members.map((member) => <div key={member.id} style={{ display: "grid", gap: 8, borderBottom: "1px solid var(--border)", padding: "10px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div><strong>{member.name}</strong><p className="text-muted">{member.role.replace("_", " ")} · {member.status}</p><small className="text-muted">Consent: {member.consentStatus || "not recorded"}{member.consentExpiresAt ? ` · expires ${new Date(member.consentExpiresAt).toLocaleDateString()}` : ""}</small></div>
        </div>
        {member.consentId && member.consentSubjectUserId === user.id && member.consentStatus === "active" && <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {PERMISSIONS.map(([permission, label]) => <label key={permission} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12 }}>
            <input type="checkbox" checked={member.permissions.includes(permission)} onChange={(e) => void updateConsentPermission(member, permission, e.target.checked)} disabled={busy || !member.permissions.includes(permission)} />{label}
          </label>)}
          <button className="btn-ghost" disabled={busy} onClick={() => void revokeConsent(member)}>Revoke consent</button>
        </div>}
        {member.userId === user.id && member.status === "active" && member.consentSubjectUserId !== user.id && <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {PERMISSIONS.map(([permission, label]) => <label key={permission} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12 }}>
            <input type="checkbox" checked={member.permissions.includes(permission)} onChange={(e) => void updateMembershipPermission(member, permission, e.target.checked)} disabled={busy || Boolean(member.consentId && !member.permissions.includes(permission))} />{label}
          </label>)}
        </div>}
      </div>)}
      {sentInvitations.length > 0 && <div><strong>Sent invitations</strong>{sentInvitations.map((inv) => <p key={inv._id} className="text-muted">{inv.role.replace("_", " ")} · {inv.status} · expires {new Date(inv.expiresAt).toLocaleDateString()}</p>)}</div>}
    </section>

    <section className="card" style={{ display: "grid", gap: 12, padding: "clamp(16px, 2.5vw, 22px)", borderRadius: 16 }}>
      <h2>Check-in activity ({checkIns.length})</h2>
      {checkIns.length === 0 ? <p className="text-muted">No scheduled check-ins.</p> : checkIns.map((item) => <div key={item._id} style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
        <div><strong>{item.title}</strong><p className="text-muted">{new Date(item.expectedAt).toLocaleString()} · {item.status}</p></div>
        {item.subjectUserId === user.id && ["scheduled", "missed"].includes(item.status) && <button className="btn-primary" disabled={busy} onClick={() => void confirmCheckIn(item._id)}>I'm safe</button>}
        {item.subjectUserId !== user.id && item.status === "missed" && <button className="btn-ghost" disabled={busy} onClick={() => void acknowledgeCheckIn(item._id)}>Acknowledge</button>}
      </div>)}
    </section>

    <section className="card" style={{ display: "grid", gap: 12, padding: "clamp(16px, 2.5vw, 22px)", borderRadius: 16 }}>
      <h2>Safety check-in</h2>
      <p className="text-muted" style={{ fontSize: 13 }}>Schedule a check-in for your own account. Missed check-ins trigger a reminder alert, not an automatic declaration of emergency.</p>
      <form onSubmit={scheduleCheckIn} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <input value={checkInTitle} onChange={(e) => setCheckInTitle(e.target.value)} required maxLength={120} />
        <input type="datetime-local" value={checkInTime} onChange={(e) => setCheckInTime(e.target.value)} required />
        <button className="btn-primary" disabled={busy || !selectedFamily}>Schedule check-in</button>
      </form>
    </section>

    <section className="card" style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
      <div><h2>Safeguarding and access concerns</h2><p className="text-muted">Report suspected coercive monitoring, fraudulent guardian claims or unauthorized access.</p></div>
      <button className="btn-ghost" onClick={() => void reportSafeguarding()} disabled={busy}>Report a concern</button>
    </section>
    <p className="text-muted" style={{ fontSize: 12 }}>Active memberships: {activeFamilyMemberships.length}. Location data is not exposed by this dashboard; any future location view must independently enforce current subject consent and server-side authorization.</p>
  </div>;
}
