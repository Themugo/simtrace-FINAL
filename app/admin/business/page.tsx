"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, TrendingUp } from "lucide-react";
import { useAuth } from "../../../lib/auth";

export default function BusinessIntelligenceDashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => { if (!loading && (!user || !["admin", "super_admin"].includes(String(user.role).toLowerCase()))) router.replace("/login"); }, [user, loading, router]);
  if (loading || !user || !["admin", "super_admin"].includes(String(user.role).toLowerCase())) return <main className="p-8 text-sm text-slate-500">Checking administrative access…</main>;
  return <main className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
    <header className="flex items-center gap-3"><TrendingUp className="h-7 w-7 text-slate-500"/><div><h1 className="text-2xl font-bold">Business Intelligence</h1><p className="text-sm text-slate-500">Revenue, retention and customer economics</p></div></header>
    <section className="rounded-2xl border border-amber-300/40 bg-amber-50 p-5 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100"><div className="flex items-start gap-3"><AlertTriangle className="mt-1 h-5 w-5"/><div><h2 className="font-semibold">Customer economics are not fully certified</h2><p className="mt-2 text-sm">The previous dashboard displayed synthetic MRR, ARR, churn and ROI values. Those figures have been removed. Use canonical invoice/payment-ledger summaries for actual collections; recurring revenue remains uncalculated until an approved recurring price schedule and accounting policy are available.</p></div></div></section>
    <div className="flex flex-wrap gap-4 text-sm"><Link className="underline" href="/admin/revenue">Canonical revenue reporting</Link><Link className="underline" href="/admin/commercial">Commercial operations</Link><Link className="underline" href="/admin/customer-success">Customer success status</Link></div>
  </main>;
}
