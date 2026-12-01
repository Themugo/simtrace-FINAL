const integrations = [
  { name: "Safaricom M-Pesa Daraja", category: "Payments", status: "ENGINEERING PRESENT — SANDBOX NOT CERTIFIED", detail: "Daraja payment initiation, query and reversal paths exist in source. Merchant onboarding, sandbox transaction evidence, signed/verified callback testing and settlement reconciliation remain pending. No subscriber-location, call or SMS-content API access is claimed." },
  { name: "Stripe", category: "Card payments", status: "ENGINEERING PRESENT — SANDBOX NOT CERTIFIED", detail: "Hosted checkout, signed webhook and refund paths exist in source. Test credentials, signed events, refund/dispute testing and payout reconciliation remain pending." },
  { name: "Kenyan bank integrations", category: "Banking", status: "NOT CONFIGURED", detail: "No bank or product has been selected and no bank API integration is claimed. A named bank, official contract and sandbox onboarding are required." },
  { name: "Airtel Africa", category: "Telecom", status: "CAPABILITY UNVERIFIED", detail: "A developer portal exists, but no SIMTRACE subscriber-location, call, SMS or SIM-registration entitlement has been verified." },
  { name: "Telkom Kenya", category: "Telecom", status: "NOT INTEGRATED", detail: "No verified Telkom Kenya API entitlement or production integration is available in this workspace." },
  { name: "Police, CEIR and Interpol systems", category: "Public authorities", status: "NOT INTEGRATED", detail: "No direct police, CEIR or Interpol system integration is claimed. Any lawful request or external action requires the appropriate authority, provider process and written approval." },
  { name: "Email and SMS delivery", category: "Messaging", status: "SOURCE READY — PROVIDER CREDENTIALS REQUIRED", detail: "OTP and notification paths support configured email/SMS providers. Sandbox credentials, destination verification, delivery receipts and operational monitoring remain pending." },
  { name: "Evidence scanning and storage", category: "Evidence", status: "FAIL-CLOSED WORKFLOW", detail: "Evidence must be stored privately and remain quarantined until scanning/integrity checks succeed. A scanner outage is not treated as a clean result." },
  { name: "External AI services", category: "AI governance", status: "DISABLED BY DEFAULT", detail: "Intelligence outputs remain advisory and source-referenced. External AI processing is not enabled by default and cannot authorize sensitive actions." },
];

export default function EcosystemPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-7 px-4 py-10 sm:px-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-widest text-sky-600">SIMTRACE integration directory</p>
        <h1 className="mt-2 text-3xl font-black text-slate-900 dark:text-white">Provider and Partner Connectivity</h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">This directory distinguishes implemented source paths from verified provider onboarding. A provider name or public developer portal does not mean SIMTRACE has production access.</p>
      </header>
      <section className="space-y-3">
        {integrations.map((item) => (
          <article key={item.name} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-xs uppercase tracking-wide text-slate-500">{item.category}</p><h2 className="mt-1 font-semibold text-slate-900 dark:text-white">{item.name}</h2></div>
              <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[10px] font-bold tracking-wide text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">{item.status}</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{item.detail}</p>
          </article>
        ))}
      </section>
      <p className="text-xs text-slate-500">No partner trust scores, transaction volumes, downloads, endorsements or certifications are displayed without verifiable source data.</p>
    </main>
  );
}
