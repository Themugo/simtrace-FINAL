import Link from "next/link";

const controls = [
  ["Account and access", "Authentication and role checks are implemented in the application. Full database tenant-isolation and independent penetration testing remain pending."],
  ["Location data", "Location access must be tied to a purpose, explicit consent, scope and expiry. No direct carrier subscriber-location capability is claimed."],
  ["Evidence", "Evidence is private and must remain quarantined until integrity and malware checks are complete. Scanner outage must fail closed."],
  ["Notifications", "Provider submission, device delivery, opening and acknowledgement are separate states. Sensitive location or evidence details must not appear in previews."],
  ["External assurance", "No SOC 2, ISO 27001, PCI DSS or other independent certification is claimed. Independent assessment and written evidence are pending."],
  ["Kenyan privacy and tax review", "Qualified legal/privacy and tax reviews, ODPC obligations, DPIA and eTIMS assessment remain outstanding. This page is not legal or tax advice."],
];

export default function TrustCenterPage() {
  return (
    <main className="mx-auto max-w-5xl space-y-7 px-4 py-10 sm:px-6">
      <header className="rounded-2xl border border-amber-300/40 bg-amber-50 p-6 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
        <p className="text-xs font-bold uppercase tracking-widest">SIMTRACE • Trust and transparency</p>
        <h1 className="mt-2 text-3xl font-black">Security and Privacy Status</h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed">This page describes the current engineering posture and outstanding independent reviews. It does not represent a security certification, service-level guarantee or legal approval.</p>
      </header>

      <section className="grid gap-4 md:grid-cols-2">
        {controls.map(([title, description]) => (
          <article key={title} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
            <h2 className="font-semibold text-slate-900 dark:text-white">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{description}</p>
          </article>
        ))}
      </section>

      <section className="rounded-xl border border-slate-200 p-5 dark:border-slate-700">
        <h2 className="font-semibold">Documents and requests</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Published privacy notices and terms must be reviewed and approved for the actual operating entity and processing purposes before production launch.</p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <Link href="/privacy" className="underline">Privacy information</Link>
          <Link href="/terms" className="underline">Terms of service</Link>
          <Link href="/compliance" className="underline">Compliance status</Link>
        </div>
      </section>
      <p className="text-xs text-slate-500">Last reviewed: 28 November 2026. Runtime and external approval status is recorded in the engineering release register.</p>
    </main>
  );
}
