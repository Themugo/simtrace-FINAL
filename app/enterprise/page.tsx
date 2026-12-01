"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ShieldCheck, Activity, Database, KeyRound, FileCheck, Cloud, Flag, ArrowUpRight } from "lucide-react";
import { useAuth } from "../../lib/auth";

const controls = [
  {
    title: "Passkeys and device trust",
    icon: KeyRound,
    state: "NOT CONNECTED",
    detail: "No verified WebAuthn/passkey enrollment service or hardware-backed device trust score is connected to this console.",
  },
  {
    title: "Compliance certifications",
    icon: FileCheck,
    state: "NOT CERTIFIED",
    detail: "No SOC 2, ISO 27001, OWASP ASVS or other independent certification evidence has been provided. Internal controls are not external certification.",
  },
  {
    title: "Audit integrity",
    icon: ShieldCheck,
    state: "RUNTIME REVIEW PENDING",
    detail: "Application audit records exist, but end-to-end immutable-chain verification and independent audit review have not been completed.",
  },
  {
    title: "Observability and telemetry",
    icon: Activity,
    state: "NOT CONNECTED",
    detail: "No live OpenTelemetry collector, RUM provider or production trace stream has been verified in this environment.",
  },
  {
    title: "Feature flags and canary controls",
    icon: Flag,
    state: "NOT CONNECTED",
    detail: "This page does not control live feature flags or canary deployments. No local UI toggle is allowed to imply a backend rollout or kill switch.",
  },
  {
    title: "Cloud cost intelligence",
    icon: Cloud,
    state: "NO BILLING DATA",
    detail: "No cloud-provider billing connector or verified cost export is connected. No sample spend figures are shown as actual spend.",
  },
  {
    title: "API governance",
    icon: Database,
    state: "STATIC INVENTORY ONLY",
    detail: "Route and API contracts can be inspected in source; live gateway versions, quotas and deprecation state have not been verified.",
  },
  {
    title: "Security operations center",
    icon: AlertTriangle,
    state: "NO SIEM FEED",
    detail: "No live SIEM/SOC provider, alert feed or incident-response integration is connected to this console.",
  },
];

export default function EnterpriseExcellencePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && (!user || !["admin", "super_admin"].includes(String(user.role).toLowerCase()))) {
      router.replace("/login");
    }
  }, [user, loading, router]);

  if (loading || !user || !["admin", "super_admin"].includes(String(user.role).toLowerCase())) {
    return <div className="p-8 text-sm text-slate-500">Checking administrative access…</div>;
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <header className="rounded-2xl border border-amber-300/40 bg-amber-50 p-5 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-1 h-6 w-6 shrink-0" />
          <div>
            <h1 className="text-xl font-bold">Enterprise Governance Status</h1>
            <p className="mt-1 text-sm">This console reports integration and certification gaps. It does not claim SOC 2/ISO certification, passkey enforcement, mTLS, live SIEM coverage or cloud-cost monitoring unless connected evidence is available.</p>
          </div>
        </div>
      </header>

      <div className="flex flex-wrap gap-3">
        <Link href="/admin" className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Open Admin Console <ArrowUpRight className="h-4 w-4" /></Link>
        <Link href="/admin/audit-logs" className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold">Review Audit Logs <ArrowUpRight className="h-4 w-4" /></Link>
        <Link href="/admin/commercial" className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold">Commercial Controls <ArrowUpRight className="h-4 w-4" /></Link>
      </div>

      <section className="grid gap-4 md:grid-cols-2">
        {controls.map((control) => {
          const Icon = control.icon;
          return (
            <article key={control.title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="rounded-lg bg-slate-100 p-2 text-slate-700 dark:bg-slate-800 dark:text-slate-200"><Icon className="h-5 w-5" /></span>
                  <h2 className="font-semibold">{control.title}</h2>
                </div>
                <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-bold tracking-wide text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">{control.state}</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{control.detail}</p>
            </article>
          );
        })}
      </section>

      <p className="text-xs text-slate-500">Statuses reflect the evidence available in this project workspace. They are not independent audit opinions or external compliance attestations.</p>
    </main>
  );
}
