"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, Building2, CreditCard, RefreshCw, ShieldAlert, Users } from "lucide-react";
import { api } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";

type Overview = {
  source: string;
  generatedAt: string;
  users: { total: number; active: number };
  organizations: { total: number; active: number };
  subscriptions: { total: number; active: number; trialing: number; past_due: number };
  invoices: { total: number; outstanding: number };
  payments: { total: number; succeeded: number; failed: number };
  reconciliation: { open: number };
  recurringRevenue: { status: string };
  livePaymentProviders: Record<string, string>;
};

const unwrap = (value: any) => value?.data ?? value;

export default function AdminPlatformControlPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = unwrap(await api.get("/api/commercial/admin/overview"));
      setOverview(result as Overview);
    } catch (err: any) {
      setOverview(null);
      setError(err?.message || "The canonical commercial overview is unavailable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && (!user || String(user.role).toLowerCase() !== "super_admin")) {
      router.replace("/login");
      return;
    }
    if (user && String(user.role).toLowerCase() === "super_admin") void load();
  }, [user, authLoading, router, load]);

  if (authLoading || !user || String(user.role).toLowerCase() !== "super_admin") return <main className="p-8 text-sm text-slate-500">Checking Super Admin access…</main>;

  const metricCards = overview ? [
    { label: "Users", value: `${overview.users.active} active / ${overview.users.total} total`, icon: Users },
    { label: "Organizations", value: `${overview.organizations.active} active / ${overview.organizations.total} total`, icon: Building2 },
    { label: "Subscriptions", value: `${overview.subscriptions.active} active · ${overview.subscriptions.trialing} trial · ${overview.subscriptions.past_due} past due`, icon: Activity },
    { label: "Invoices", value: `${overview.invoices.outstanding} outstanding / ${overview.invoices.total} total`, icon: CreditCard },
    { label: "Payments", value: `${overview.payments.succeeded} succeeded · ${overview.payments.failed} failed`, icon: CreditCard },
    { label: "Reconciliation", value: `${overview.reconciliation.open} open exceptions`, icon: ShieldAlert },
  ] : [];

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-700">
        <div><h1 className="text-2xl font-bold">SIMTRACE Platform Super Admin</h1><p className="mt-1 text-sm text-slate-500">Live aggregate metrics from canonical PostgreSQL commercial ledgers.</p></div>
        <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh</button>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{error}</div>}
      {loading && !overview && <p className="py-8 text-sm text-slate-500">Loading canonical platform metrics…</p>}
      {!loading && !overview && !error && <p className="py-8 text-sm text-slate-500">No overview data is available.</p>}

      {overview && <>
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {metricCards.map((metric) => { const Icon = metric.icon; return <article key={metric.label} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900"><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500"><Icon className="h-4 w-4" />{metric.label}</div><p className="mt-3 text-lg font-bold text-slate-900 dark:text-white">{metric.value}</p></article>; })}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
          <h2 className="font-semibold">Payment provider readiness</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {Object.entries(overview.livePaymentProviders || {}).map(([provider, status]) => <div key={provider} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700"><div className="text-xs uppercase text-slate-500">{provider}</div><div className="mt-1 font-semibold">{status}</div></div>)}
          </div>
          <p className="mt-3 text-xs text-slate-500">Recurring revenue status: {overview.recurringRevenue.status}. No MRR/ARR is inferred where a recurring price schedule is unavailable.</p>
        </section>
        <p className="text-xs text-slate-500">Source: {overview.source} · Generated: {new Date(overview.generatedAt).toLocaleString()}</p>
      </>}

      <nav className="flex flex-wrap gap-4 text-sm"><Link className="underline" href="/admin/commercial">Commercial controls</Link><Link className="underline" href="/admin/revenue">Revenue reporting</Link><Link className="underline" href="/admin/users">User governance status</Link></nav>
    </main>
  );
}
