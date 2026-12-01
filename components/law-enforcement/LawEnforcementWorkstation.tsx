import { useState } from "react";

type SectionId =
  | "command" | "workspace" | "devices" | "investigations" | "evidence"
  | "recovery" | "location" | "command-governance" | "audit" | "account";

type Section = { id: SectionId; label: string; description: string; detail: string };

const sections: Section[] = [
  { id: "command", label: "Command overview", description: "Authority status, command structure, workload and oversight.", detail: "Command dashboards require an adopted authority, provisioned hierarchy, verified command identity and an authority-scoped data connection." },
  { id: "workspace", label: "My operational workspace", description: "Assignments, inspections, field visits and pending actions.", detail: "Officer assignments must be resolved from a verified institutional identity, active appointment, current assignment and approved role grant. No mock assignments are shown." },
  { id: "devices", label: "Device intelligence", description: "Canonical device lookup, identifier observations and history.", detail: "Device intelligence must use the canonical Device resolver through an approved opaque-reference contract. No device lookup is performed in this preview." },
  { id: "investigations", label: "Investigations & cases", description: "Case lifecycle, investigator assignments, chronology and escalation.", detail: "The existing investigation routes are not mounted on the provider API. They must not be exposed until the authority model/repository cutover and release controls are certified." },
  { id: "evidence", label: "Evidence & custody", description: "Capture, secure storage, integrity verification and custody review.", detail: "The authority evidence storage adapter, authority-owned keys, custody repositories and authenticated evidence workflow are not yet certified. Evidence capture and upload are disabled." },
  { id: "recovery", label: "Recovery coordination", description: "Assigned recovery work, verified updates and handover.", detail: "Recovery services exist in the provider application. They are not automatically available to government officers; an authority-owned integration and authorization contract is required." },
  { id: "location", label: "Location operations", description: "Legal basis, consent, approvals, sessions and audit history.", detail: "Location services remain separately gated. Officer status alone is not authorization. No location request, tracking or provider lookup is initiated here." },
  { id: "command-governance", label: "Command & supervision", description: "Appointments, assignments, supervisor relationships and role grants.", detail: "Officer governance models and services exist, but must run against the authority data plane with verified identity, scope and maker-checker controls before operational use." },
  { id: "audit", label: "Activity, audit & compliance", description: "Case activity, evidence access, governance events and compliance review.", detail: "Authority audit and shared event services must be connection-injected, integrity-protected and tested before exposing institutional records." },
  { id: "account", label: "Account & security", description: "Officer identity, appointment, session security and access status.", detail: "This preview does not resolve or display an officer identity. Institutional authentication and session lifecycle are not yet connected to this workstation." },
];

const blockers = [
  "Authority runtime startup deliberately refuses to listen until institutional services, shared evidence/audit/notification models, KMS, storage, authentication and workers are cut over and certified.",
  "The provider runtime explicitly rejects authority-only connection and key material. This separation must be preserved.",
  "The legacy Law Enforcement router is intentionally not mounted in the provider API. Mounting it would expose handlers backed by the provider-side model context and would bypass the required sovereignty boundary.",
  "Formal government adoption and a separately verified operational release are not present. Development completion cannot grant operational authority.",
];

export default function LawEnforcementWorkstation({ initialSection = "command" }: { initialSection?: SectionId }) {
  const [active, setActive] = useState<SectionId>(initialSection);
  const selected = sections.find((section) => section.id === active) ?? sections[0];

  return (
    <main className="law-enforcement-workstation" style={{ maxWidth: 1440, margin: "0 auto", padding: "clamp(1rem, 3vw, 2rem)", color: "var(--foreground, #e8edf5)" }}>
      <header style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 22 }}>
        <div style={{ minWidth: 240, flex: "1 1 480px" }}>
          <div style={{ color: "var(--sky, #38bdf8)", fontSize: 12, fontWeight: 800, letterSpacing: ".12em", textTransform: "uppercase" }}>SIMTRACE · Institutional workspace</div>
          <h1 style={{ fontSize: "clamp(1.7rem, 3vw, 2.5rem)", fontWeight: 800, margin: "8px 0" }}>Law Enforcement Workstation</h1>
          <p style={{ color: "var(--muted, #94a3b8)", lineHeight: 1.6, maxWidth: 760, margin: 0 }}>One authority-scoped workspace for command, investigations, device intelligence, field inspections, evidence, recovery and oversight. Field work is a workflow within this portal—not a separate portal.</p>
        </div>
        <div style={{ border: "1px solid #b45309", background: "rgba(180,83,9,.12)", color: "#fbbf24", borderRadius: 12, padding: "10px 14px", fontSize: 13, fontWeight: 750 }} role="status">NON-OPERATIONAL · RELEASE GATED</div>
      </header>

      <section style={{ border: "1px solid var(--border, #334155)", borderRadius: 14, padding: 18, marginBottom: 20, background: "var(--card, rgba(15,23,42,.55))" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: 12, color: "var(--muted, #94a3b8)", fontWeight: 700, textTransform: "uppercase", letterSpacing: ".08em" }}>Authority runtime</div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 5 }}>Not certified for operational startup</div>
          </div>
          <div style={{ fontSize: 12, color: "var(--muted, #94a3b8)" }}>Officer identity: not resolved · Live records: not connected</div>
        </div>
        <p style={{ color: "var(--muted, #94a3b8)", lineHeight: 1.6, margin: "12px 0 0" }}>This is the unified workstation interface preview. It deliberately displays no fabricated officer, case, device, evidence, location or command data. Operational actions remain unavailable until the authority data plane and formal release prerequisites are completed.</p>
      </section>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 235px), 1fr))", gap: 18, alignItems: "start" }}>
        <nav aria-label="Law Enforcement workstation sections" style={{ border: "1px solid var(--border, #334155)", borderRadius: 14, padding: 10, background: "var(--card, rgba(15,23,42,.45))" }}>
          <div style={{ padding: "8px 10px 12px", color: "var(--muted, #94a3b8)", fontSize: 11, fontWeight: 800, letterSpacing: ".1em", textTransform: "uppercase" }}>Workstation navigation</div>
          {sections.map((section) => (
            <button key={section.id} type="button" onClick={() => setActive(section.id)} aria-current={active === section.id ? "page" : undefined} style={{ width: "100%", textAlign: "left", display: "block", border: active === section.id ? "1px solid var(--sky, #38bdf8)" : "1px solid transparent", background: active === section.id ? "rgba(14,165,233,.12)" : "transparent", color: "inherit", borderRadius: 9, padding: "11px 10px", marginBottom: 4, cursor: "pointer" }}>
              <span style={{ display: "block", fontSize: 13, fontWeight: 750 }}>{section.label}</span>
              <span style={{ display: "block", fontSize: 11, color: "var(--muted, #94a3b8)", marginTop: 3, lineHeight: 1.4 }}>{section.description}</span>
            </button>
          ))}
        </nav>

        <section style={{ gridColumn: "span 2", minWidth: 0, border: "1px solid var(--border, #334155)", borderRadius: 14, padding: "clamp(16px, 2vw, 24px)", background: "var(--card, rgba(15,23,42,.45))" }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <div>
              <div style={{ color: "var(--sky, #38bdf8)", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: ".1em" }}>Selected workspace</div>
              <h2 style={{ fontSize: 22, fontWeight: 800, margin: "7px 0" }}>{selected.label}</h2>
              <p style={{ color: "var(--muted, #94a3b8)", lineHeight: 1.6, margin: 0 }}>{selected.description}</p>
            </div>
            <span style={{ border: "1px solid #92400e", color: "#fbbf24", borderRadius: 999, padding: "5px 10px", fontSize: 11, fontWeight: 800 }}>GATED</span>
          </div>
          <div style={{ marginTop: 22, padding: 16, borderRadius: 11, background: "rgba(148,163,184,.07)", border: "1px solid var(--border, #334155)" }}>
            <h3 style={{ fontSize: 14, fontWeight: 800, margin: "0 0 8px" }}>Integration and access status</h3>
            <p style={{ color: "var(--muted, #94a3b8)", lineHeight: 1.7, margin: 0 }}>{selected.detail}</p>
          </div>
          <div style={{ marginTop: 20 }}>
            <h3 style={{ fontSize: 14, fontWeight: 800, margin: "0 0 10px" }}>Operational data</h3>
            <div style={{ border: "1px dashed var(--border, #475569)", borderRadius: 10, padding: 18, color: "var(--muted, #94a3b8)", fontSize: 13, lineHeight: 1.6 }}>No live records are displayed. The authority API, verified officer session and authorization context are not connected to this preview. No demo records are substituted.</div>
          </div>
        </section>
      </div>

      <section style={{ marginTop: 20, border: "1px solid var(--border, #334155)", borderRadius: 14, padding: 18 }}>
        <h2 style={{ fontSize: 16, fontWeight: 800, margin: "0 0 12px" }}>Release and integration blockers</h2>
        <ol style={{ margin: 0, paddingLeft: 20, color: "var(--muted, #94a3b8)", lineHeight: 1.75, fontSize: 13 }}>
          {blockers.map((blocker, index) => <li key={index} style={{ marginBottom: 6 }}>{blocker}</li>)}
        </ol>
      </section>
    </main>
  );
}
