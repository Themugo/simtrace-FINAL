import Link from "next/link";

const capabilities = [
  { name: "Device registration", status: "AVAILABLE — OWNERSHIP REVIEW REQUIRED", detail: "A device registration record can be submitted through the canonical API. Registration alone does not prove ownership or activate remote actions." },
  { name: "Ownership passport and transfer", status: "NOT CERTIFIED", detail: "No external OEM, retailer, insurer or GSMA ownership registry is connected. Ownership transfers require a dedicated verified workflow and are not performed by this page." },
  { name: "Device trust scoring", status: "ADVISORY ONLY", detail: "Any risk or trust analysis must use validated source records and remain advisory. It cannot independently lock a device, authorize tracking or grant access." },
  { name: "Fraud intelligence exchange", status: "NOT CONNECTED", detail: "No Interpol, police, carrier, CEIR or external fraud-exchange feed is connected. No external blacklist broadcast is claimed." },
  { name: "Partner certifications", status: "NO EXTERNAL CERTIFICATES", detail: "No repair hub, insurer, retailer, telecom operator or hardware manufacturer certification is asserted without signed evidence and a verified issuer." },
  { name: "Developer marketplace", status: "NOT AVAILABLE", detail: "No marketplace downloads, partner plugins or usage counts are connected to this project environment." },
];

export default function TrustPlatformPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-7 px-4 py-10 sm:px-6">
      <header className="rounded-2xl border border-amber-300/40 bg-amber-50 p-6 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
        <p className="text-xs font-bold uppercase tracking-widest">SIMTRACE • Device trust</p>
        <h1 className="mt-2 text-3xl font-black">Device Trust and Ownership Status</h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed">This page reports implemented and unconnected capabilities. It does not create ownership certificates, issue partner badges, query private carrier systems or broadcast blacklist requests.</p>
      </header>
      <section className="grid gap-4 md:grid-cols-2">
        {capabilities.map((capability) => (
          <article key={capability.name} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold text-slate-900 dark:text-white">{capability.name}</h2><span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">{capability.status}</span></div>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{capability.detail}</p>
          </article>
        ))}
      </section>
      <div className="flex flex-wrap gap-4 text-sm"><Link className="underline" href="/devices">Open device console</Link><Link className="underline" href="/recovery">Open recovery workflows</Link><Link className="underline" href="/ecosystem">View provider connectivity</Link></div>
    </main>
  );
}
