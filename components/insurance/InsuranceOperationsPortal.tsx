import React, { useEffect, useState } from "react";
import { api } from "../../lib/api";
import {
  Activity, AlertTriangle, ArrowUpRight, BadgeCheck, BriefcaseBusiness, Building2,
  CheckCircle2, ChevronDown, ClipboardCheck, FileCheck2, FileClock, FileSearch,
  Fingerprint, HeartPulse, LayoutDashboard, LockKeyhole, Menu, Search, Shield,
  ShieldCheck, ShieldEllipsis, Smartphone, Users, X
} from "lucide-react";
import "./insurance-portal.css";

type Section = "overview" | "claims" | "verification" | "recovery" | "integrations" | "compliance" | "team";

const navigation: { id: Section; label: string; icon: React.ElementType; group: string }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, group: "Workspace" },
  { id: "claims", label: "Claims desk", icon: ClipboardCheck, group: "Workspace" },
  { id: "verification", label: "Device verification", icon: Smartphone, group: "Workspace" },
  { id: "recovery", label: "Recovery coordination", icon: Activity, group: "Workspace" },
  { id: "integrations", label: "Insurer integrations", icon: Building2, group: "Governance" },
  { id: "compliance", label: "Compliance & audit", icon: FileCheck2, group: "Governance" },
  { id: "team", label: "Team & permissions", icon: Users, group: "Governance" },
];

const prospects = [
  { name: "Jubilee Insurance", initials: "JI", detail: "Potential onboarding participant", color: "violet" },
  { name: "Britam", initials: "B", detail: "Potential onboarding participant", color: "blue" },
  { name: "CIC Insurance", initials: "CIC", detail: "Potential onboarding participant", color: "teal" },
];

function StatusPill({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "warning" | "success" }) {
  return <span className={`ins-status ins-status--${tone}`}><span />{children}</span>;
}

function EmptyWorkspace({ icon: Icon, title, description }: { icon: React.ElementType; title: string; description: string }) {
  return <div className="ins-empty">
    <div className="ins-empty-icon"><Icon size={23} /></div>
    <h3>{title}</h3>
    <p>{description}</p>
    <span className="ins-empty-foot"><LockKeyhole size={13} /> Operational data will appear only after authorization and verified integration</span>
  </div>;
}

export default function InsuranceOperationsPortal() {
  const [active, setActive] = useState<Section>("overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [organizations, setOrganizations] = useState<any[]>([]);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState("");
  const [foundationStatus, setFoundationStatus] = useState<any>(null);
  const [foundationLoading, setFoundationLoading] = useState(false);
  const [foundationError, setFoundationError] = useState("");
  const current = navigation.find(item => item.id === active)!;
  const selectedOrganization = organizations.find(item => item.insurer_organization_id === selectedOrganizationId);

  useEffect(() => {
    let cancelled = false;
    api.insuranceOrganizations().then((response) => {
      if (cancelled) return;
      const rows = Array.isArray(response?.data) ? response.data : [];
      setOrganizations(rows);
      setSelectedOrganizationId((currentId) => currentId || rows[0]?.insurer_organization_id || "");
    }).catch((error: any) => {
      if (!cancelled) setFoundationError(error?.message || "Insurer account directory is unavailable.");
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!selectedOrganizationId) {
      setFoundationStatus(null);
      return;
    }
    let cancelled = false;
    setFoundationLoading(true);
    setFoundationError("");
    api.insuranceFoundationStatus(selectedOrganizationId).then((response) => {
      if (!cancelled) setFoundationStatus(response?.data ?? null);
    }).catch((error: any) => {
      if (!cancelled) {
        setFoundationStatus(null);
        setFoundationError(error?.message || "Insurer security status is unavailable.");
      }
    }).finally(() => {
      if (!cancelled) setFoundationLoading(false);
    });
    return () => { cancelled = true; };
  }, [selectedOrganizationId]);

  const select = (section: Section) => {
    setActive(section);
    setMobileOpen(false);
  };

  return <div className="ins-portal">
    <aside className={`ins-sidebar ${mobileOpen ? "is-open" : ""}`}>
      <div className="ins-brand">
        <div className="ins-brand-mark"><ShieldCheck size={22} /></div>
        <div><strong>SIMTRACE</strong><span>INSURANCE OPERATIONS</span></div>
        <button className="ins-mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={18}/></button>
      </div>
      <div className="ins-org-switch">
        <div className="ins-org-avatar"><Building2 size={17}/></div>
        <div className="ins-org-switch-copy">
          <strong>{selectedOrganization?.legal_name || "Insurer workspace"}</strong>
          <span>{organizations.length ? `${selectedOrganization?.role_key?.replaceAll("_", " ") || "Membership"} · ${selectedOrganization?.operational_status || "status pending"}` : "No active insurer membership"}</span>
        </div>
        {organizations.length > 1 ? <select aria-label="Select insurer organization" className="ins-org-select" value={selectedOrganizationId} onChange={(event) => setSelectedOrganizationId(event.target.value)}>
          {organizations.map((organization) => <option key={organization.insurer_organization_id} value={organization.insurer_organization_id}>{organization.legal_name}</option>)}
        </select> : <ChevronDown size={15}/>}
      </div>
      <nav className="ins-nav">
        <div className="ins-nav-label">WORKSPACE</div>
        {navigation.filter(n => n.group === "Workspace").map(item => {
          const Icon = item.icon;
          return <button key={item.id} className={`ins-nav-item ${active === item.id ? "active" : ""}`} onClick={() => select(item.id)}>
            <Icon size={17}/><span>{item.label}</span>{active === item.id && <i/>}
          </button>;
        })}
        <div className="ins-nav-label ins-nav-label--second">GOVERNANCE</div>
        {navigation.filter(n => n.group === "Governance").map(item => {
          const Icon = item.icon;
          return <button key={item.id} className={`ins-nav-item ${active === item.id ? "active" : ""}`} onClick={() => select(item.id)}>
            <Icon size={17}/><span>{item.label}</span>{active === item.id && <i/>}
          </button>;
        })}
      </nav>
      <div className="ins-sidebar-bottom">
        <div className="ins-gate-card">
          <div className="ins-gate-top"><LockKeyhole size={15}/><span>PRODUCTION GATE</span></div>
          <strong>External approval required</strong>
          <p>Partner agreements, credentials and security certification are not yet verified.</p>
          <StatusPill tone="warning">Preview mode</StatusPill>
        </div>
        <div className="ins-user">
          <div className="ins-user-avatar">ST</div><div><strong>SIMTRACE workspace</strong><span>Institutional operations</span></div>
          <button aria-label="User menu"><ChevronDown size={15}/></button>
        </div>
      </div>
    </aside>

    {mobileOpen && <button className="ins-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation"/>}
    <main className="ins-main">
      <header className="ins-topbar">
        <button className="ins-mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20}/></button>
        <div className="ins-breadcrumb">Institutional <span>/</span> Insurance <span>/</span> <strong>{current.label}</strong></div>
        <div className="ins-top-actions">
          <div className="ins-environment"><span/> PREVIEW ENVIRONMENT</div>
          <button className="ins-icon-button" aria-label="Search"><Search size={17}/></button>
          <div className="ins-top-avatar">ST</div>
        </div>
      </header>

      <div className="ins-content">
        <div className="ins-page-heading">
          <div>
            <div className="ins-eyebrow"><Shield size={14}/> INSURANCE OPERATIONS</div>
            <h1>{active === "overview" ? "Insurance workspace" : current.label}</h1>
            <p>{active === "overview"
              ? "A controlled workspace for insured-device verification, claims coordination and insurer governance."
              : sectionDescription(active)}</p>
          </div>
          <div className="ins-heading-actions"><StatusPill tone="warning">Preview only</StatusPill></div>
        </div>

        <div className="ins-trust-banner">
          <div className="ins-trust-icon"><AlertTriangle size={18}/></div>
          <div><strong>Insurer integrations are not connected</strong><p>This workspace is a controlled preview. No insurer has approved SIMTRACE access; no insurer API, policy feed, operational claim or settlement feed is active. The tenant directory and security status are loaded separately when available.</p></div>
          <span className="ins-banner-tag">GATE F · BLOCKED</span>
        </div>

        <div className="ins-foundation-state" role="status" aria-live="polite">
          {foundationLoading ? <span>Loading insurer security status…</span> :
            foundationError ? <span>{foundationError}</span> :
            foundationStatus ? <>
              <strong>{foundationStatus.legalName}</strong>
              <span>Organization: {foundationStatus.verificationStatus} · {foundationStatus.operationalStatus}</span>
              <StatusPill tone={foundationStatus.releaseGate === "BLOCKED" ? "warning" : "success"}>{foundationStatus.releaseGate || "Status available"}</StatusPill>
            </> :
            <span>{organizations.length ? "Select an insurer organization to view its security status." : "Sign in with an insurer account to load authorized organization memberships."}</span>}
        </div>

        {active === "overview" && <Overview onSelect={select}/>}
        {active === "claims" && <ClaimsDesk/>}
        {active === "verification" && <Verification/>}
        {active === "recovery" && <Recovery/>}
        {active === "integrations" && <Integrations/>}
        {active === "compliance" && <Compliance/>}
        {active === "team" && <Team/>}

        <footer className="ins-footer"><span>SIMTRACE · INSURANCE OPERATIONS</span><span>Access is purpose-limited, tenant-scoped and auditable by design.</span></footer>
      </div>
    </main>
  </div>;
}

function sectionDescription(section: Section) {
  const descriptions: Record<Section, string> = {
    overview: "Institutional insurance operations overview.",
    claims: "Review claim intake, evidence readiness and insurer decision workflows.",
    verification: "Validate device identity and policy associations against authoritative sources.",
    recovery: "Coordinate recovery updates using only approved claim-purpose disclosures.",
    integrations: "Manage insurer onboarding, API scope approvals and connection certification.",
    compliance: "Review access governance, evidence custody and auditable operational events.",
    team: "Define institutional membership, role boundaries and maker-checker responsibilities.",
  };
  return descriptions[section];
}

function Overview({ onSelect }: { onSelect: (s: Section) => void }) {
  return <>
    <div className="ins-metric-grid">
      {[
        { label: "Connected insurers", value: "—", note: "No verified partner connections", icon: Building2 },
        { label: "Active policies", value: "—", note: "Authoritative policy feed unavailable", icon: FileCheck2 },
        { label: "Claims in progress", value: "—", note: "No operational claims loaded", icon: ClipboardCheck },
        { label: "Verified devices", value: "—", note: "Awaiting insurer/device validation", icon: Smartphone },
      ].map((m) => { const Icon = m.icon; return <div className="ins-metric" key={m.label}>
        <div className="ins-metric-top"><span>{m.label}</span><Icon size={17}/></div><strong>{m.value}</strong><small>{m.note}</small>
      </div>; })}
    </div>

    <div className="ins-section-grid">
      <section className="ins-panel ins-panel--wide">
        <div className="ins-panel-heading"><div><h2>Claims operations</h2><p>Workflow readiness · no live claims loaded</p></div><button className="ins-text-link" onClick={() => onSelect("claims")}>Open claims desk <ArrowUpRight size={14}/></button></div>
        <div className="ins-workflow">
          {[
            { icon: FileClock, title: "Intake", text: "Owner-submitted claim request" },
            { icon: FileSearch, title: "Assessment", text: "Assigned insurer review" },
            { icon: BadgeCheck, title: "Decision", text: "Authorized maker-checker" },
            { icon: CheckCircle2, title: "Settlement", text: "Verified payment evidence" },
          ].map((step, i) => { const Icon = step.icon; return <div className="ins-workflow-step" key={step.title}>
            <div className="ins-workflow-icon"><Icon size={18}/></div><strong>{step.title}</strong><span>{step.text}</span>{i < 3 && <div className="ins-workflow-line"/>}
          </div>; })}
        </div>
        <div className="ins-inline-note"><LockKeyhole size={14}/> Workflow stages are design definitions, not active processing states.</div>
      </section>

      <section className="ins-panel">
        <div className="ins-panel-heading"><div><h2>Integration readiness</h2><p>External dependency status</p></div><StatusPill tone="warning">Blocked</StatusPill></div>
        <div className="ins-readiness-list">
          {[
            ["Legal agreement", "Not supplied"],
            ["Approved API scope", "Not verified"],
            ["Sandbox credentials", "Not supplied"],
            ["Webhook certification", "Not tested"],
            ["Production approval", "Not granted"],
          ].map(([label, status]) => <div className="ins-readiness-row" key={label}><span>{label}</span><strong>{status}</strong></div>)}
        </div>
        <button className="ins-secondary-button" onClick={() => onSelect("integrations")}>Review onboarding requirements <ArrowUpRight size={14}/></button>
      </section>
    </div>

    <div className="ins-section-grid ins-section-grid--bottom">
      <section className="ins-panel">
        <div className="ins-panel-heading"><div><h2>Insurer onboarding</h2><p>Prospective participants only</p></div><button className="ins-text-link" onClick={() => onSelect("integrations")}>View all <ArrowUpRight size={14}/></button></div>
        <div className="ins-prospect-list">{prospects.map(p => <div className="ins-prospect" key={p.name}><div className={`ins-prospect-logo ${p.color}`}>{p.initials}</div><div><strong>{p.name}</strong><span>{p.detail}</span></div><StatusPill>Not onboarded</StatusPill></div>)}</div>
      </section>
      <section className="ins-panel">
        <div className="ins-panel-heading"><div><h2>Security posture</h2><p>Required release controls</p></div><ShieldEllipsis size={18}/></div>
        <div className="ins-security-list">
          <div><Fingerprint size={16}/><span>Tenant isolation</span><StatusPill tone="warning">Pending</StatusPill></div>
          <div><LockKeyhole size={16}/><span>Private evidence custody</span><StatusPill tone="warning">Pending</StatusPill></div>
          <div><Users size={16}/><span>Role & maker-checker tests</span><StatusPill tone="warning">Pending</StatusPill></div>
          <div><HeartPulse size={16}/><span>Settlement reconciliation</span><StatusPill tone="warning">Pending</StatusPill></div>
        </div>
      </section>
    </div>
  </>;
}

function ClaimsDesk() {
  return <div className="ins-panel ins-panel--full">
    <div className="ins-panel-heading"><div><h2>Claims desk</h2><p>Claim intake and review lifecycle</p></div><StatusPill tone="warning">No live claim feed</StatusPill></div>
    <div className="ins-filter-row"><div className="ins-search-field"><Search size={15}/><span>Search claims will be available after insurer authorization</span></div><span className="ins-filter-chip">All statuses <ChevronDown size={13}/></span><span className="ins-filter-chip">Date range <ChevronDown size={13}/></span></div>
    <EmptyWorkspace icon={ClipboardCheck} title="Claims queue is not connected" description="No claims have been loaded into this institutional workspace. A verified insurer API and tenant-scoped claim assignment are required before claim records can appear here."/>
  </div>;
}

function Verification() {
  return <div className="ins-section-grid">
    <section className="ins-panel ins-panel--wide">
      <div className="ins-panel-heading"><div><h2>Device verification workflow</h2><p>Confirm insured-device associations with authoritative insurer records</p></div><StatusPill tone="warning">Not connected</StatusPill></div>
      <div className="ins-verify-steps">
        {[
          ["01", "Canonical device identity", "Resolve the device against SIMTRACE's canonical device record."],
          ["02", "Ownership and association", "Validate current ownership and effective-dated policy association."],
          ["03", "Insurer confirmation", "Obtain authoritative policy and insured-device confirmation."],
          ["04", "Purpose-limited result", "Return only the minimum verification result permitted by the approved scope."],
        ].map(s => <div className="ins-verify-step" key={s[0]}><b>{s[0]}</b><div><strong>{s[1]}</strong><p>{s[2]}</p></div></div>)}
      </div>
    </section>
    <section className="ins-panel">
      <div className="ins-panel-heading"><div><h2>Verification boundaries</h2><p>Data protection controls</p></div><ShieldCheck size={18}/></div>
      <ul className="ins-bullet-list"><li>SIMTRACE registration does not establish insurance coverage.</li><li>User-submitted policy details are not authoritative proof.</li><li>Policy dates, exclusions and claim eligibility require insurer confirmation.</li><li>IMEI and ownership evidence remain purpose-limited.</li></ul>
    </section>
  </div>;
}

function Recovery() {
  return <div className="ins-section-grid">
    <section className="ins-panel ins-panel--wide">
      <div className="ins-panel-heading"><div><h2>Recovery coordination</h2><p>Claim-linked recovery status exchange</p></div><StatusPill tone="warning">Coordination disabled</StatusPill></div>
      <EmptyWorkspace icon={Activity} title="No recovery cases are shared" description="Recovery coordination will only expose claim-relevant status after the insurer's approved purpose, legal basis, data fields and receiving roles are verified."/>
    </section>
    <section className="ins-panel">
      <div className="ins-panel-heading"><div><h2>Disclosure policy</h2><p>Minimum necessary information</p></div><LockKeyhole size={18}/></div>
      <div className="ins-disclosure"><strong>May be considered after approval</strong><p>Claim reference, device verification result and narrowly scoped recovery status.</p></div>
      <div className="ins-disclosure ins-disclosure--blocked"><strong>Not available in this workspace</strong><p>Raw telecom records, subscriber identity, unrestricted location history and law-enforcement notes.</p></div>
    </section>
  </div>;
}

function Integrations() {
  return <>
    <section className="ins-panel ins-panel--full">
      <div className="ins-panel-heading"><div><h2>Insurer partners</h2><p>Prospective onboarding records · no contractual relationship implied</p></div><StatusPill tone="warning">0 verified connections</StatusPill></div>
      <div className="ins-provider-grid">{prospects.map(p => <div className="ins-provider-card" key={p.name}><div className="ins-provider-head"><div className={`ins-prospect-logo ${p.color}`}>{p.initials}</div><StatusPill>Prospect</StatusPill></div><h3>{p.name}</h3><p>Potential institutional participant. No API credentials, executed agreement or operational entitlement has been verified.</p><div className="ins-provider-foot"><span>Connection state</span><strong>Not connected</strong></div></div>)}</div>
    </section>
    <section className="ins-panel ins-panel--full ins-onboarding-panel">
      <div className="ins-panel-heading"><div><h2>Partner activation checklist</h2><p>Every insurer and API product requires independent evidence</p></div><BriefcaseBusiness size={19}/></div>
      <div className="ins-checklist">
        {["Verify legal entity and authorized contacts","Execute service and data-sharing agreement","Approve API documentation, fields, purpose and jurisdiction","Obtain sandbox credentials and webhook specifications","Pass authentication, replay, retry and duplicate-event tests","Pass tenant-isolation, evidence-security and browser/mobile tests","Obtain written production approval and escalation procedures"].map((item,i)=><div key={item}><span>{String(i+1).padStart(2,"0")}</span><p>{item}</p><StatusPill tone="warning">Outstanding</StatusPill></div>)}
      </div>
    </section>
  </>;
}

function Compliance() {
  return <div className="ins-section-grid">
    <section className="ins-panel ins-panel--wide">
      <div className="ins-panel-heading"><div><h2>Compliance controls</h2><p>Required governance and evidence safeguards</p></div><StatusPill tone="warning">Certification pending</StatusPill></div>
      <div className="ins-compliance-grid">
        {[
          ["Tenant-scoped access", "Every policy, claim, export and callback must enforce insurer organization scope.", Fingerprint],
          ["Evidence custody", "Private authenticated storage, content checks, hashes, retention and audited retrieval.", LockKeyhole],
          ["Purpose limitation", "Disclose only approved claim-related fields to the authorized recipient.", ShieldCheck],
          ["Settlement integrity", "Paid status must follow authenticated settlement evidence and reconciliation.", HeartPulse],
        ].map(([title,desc,Icon]: any)=><div className="ins-compliance-card" key={title}><Icon size={19}/><strong>{title}</strong><p>{desc}</p><StatusPill tone="warning">Not certified</StatusPill></div>)}
      </div>
    </section>
    <section className="ins-panel">
      <div className="ins-panel-heading"><div><h2>Audit event categories</h2><p>Planned auditable actions</p></div><FileCheck2 size={18}/></div>
      <ul className="ins-bullet-list"><li>Insurer membership and role changes</li><li>Policy verification requests and outcomes</li><li>Claim access, assignment and decisions</li><li>Evidence upload, view and export events</li><li>Webhook receipt and reconciliation events</li></ul>
      <div className="ins-inline-note"><LockKeyhole size={14}/> No live audit stream is connected to this preview.</div>
    </section>
  </div>;
}

function Team() {
  return <div className="ins-section-grid">
    <section className="ins-panel ins-panel--wide">
      <div className="ins-panel-heading"><div><h2>Institutional access model</h2><p>Proposed roles · no insurer members provisioned</p></div><StatusPill tone="warning">Not provisioned</StatusPill></div>
      <div className="ins-role-list">
        {[
          ["Organization administrator", "Manage insurer workspace membership and approved configuration."],
          ["Claims assessor", "Review assigned claims and submit documented assessments."],
          ["Claims approver", "Approve or reject claims under maker-checker controls."],
          ["Compliance auditor", "Read authorized audit records without operational mutation rights."],
          ["Integration operator", "Manage approved integration health and technical diagnostics."],
        ].map(([role,desc])=><div key={role}><div className="ins-role-icon"><Users size={17}/></div><div><strong>{role}</strong><p>{desc}</p></div><StatusPill>Proposed</StatusPill></div>)}
      </div>
    </section>
    <section className="ins-panel">
      <div className="ins-panel-heading"><div><h2>Access principles</h2><p>Independent institutional ownership</p></div><Shield size={18}/></div>
      <ul className="ins-bullet-list"><li>Insurer users belong to a verified organization.</li><li>Claims access is assignment- and tenant-scoped.</li><li>Decision maker and checker must be distinct.</li><li>Auditors receive read-only, purpose-limited access.</li><li>SIMTRACE platform administration does not imply insurer decision authority.</li></ul>
    </section>
  </div>;
}
