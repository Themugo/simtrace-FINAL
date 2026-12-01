import Link from "next/link";

const areas = [
  ["Kenya Data Protection Act, 2019", "Engineering safeguards exist for consent, access control, auditability and private evidence. Controller/processor roles, lawful bases, child data, DPIA, retention, transfers and ODPC registration duties require qualified review."],
  ["Children and family safety", "Guardian authority, age-appropriate notices, best interests, consent and revocation must be approved by legal/privacy reviewers before family monitoring features are enabled."],
  ["Location and device tracking", "Tracking must fail closed without explicit consent, purpose, scope and expiry. No direct carrier-location capability is claimed."],
  ["Evidence and institutional access", "Private storage, quarantine, scanning and scoped access controls are implemented in source. Runtime tenant isolation and independent security testing remain pending."],
  ["Payments and accounting", "Provider event integrity, invoice, refund, credit-note and settlement controls exist in source. Provider sandbox certification, ledger reconciliation and finance/accounting approval remain pending."],
  ["KRA and eTIMS", "No KRA-certified eTIMS integration is claimed. Tax status, VAT applicability, official OSCU/VSCU specifications and certification must be reviewed with a qualified Kenyan tax professional."],
  ["External security certifications", "No SOC 2, ISO 27001, PCI DSS, CJIS or other external certification is claimed. Independent audit and written certification evidence are not available in this workspace."],
];

export default function CompliancePage() {
  return (
    <main className="mx-auto max-w-5xl space-y-7 px-4 py-10 sm:px-6">
      <header className="rounded-2xl border border-amber-300/40 bg-amber-50 p-6 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
        <p className="text-xs font-bold uppercase tracking-widest">SIMTRACE compliance workspace</p>
        <h1 className="mt-2 text-3xl font-black">Compliance Assessment Status</h1>
        <p className="mt-3 text-sm">This is an engineering gap summary, not a legal opinion, tax opinion or independent compliance certification.</p>
      </header>
      <section className="space-y-3">
        {areas.map(([title, detail]) => (
          <article key={title} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
            <h2 className="font-semibold text-slate-900 dark:text-white">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{detail}</p>
          </article>
        ))}
      </section>
      <div className="flex flex-wrap gap-4 text-sm"><Link className="underline" href="/trust-center">Trust and privacy status</Link><Link className="underline" href="/enterprise">Enterprise governance status</Link></div>
    </main>
  );
}
