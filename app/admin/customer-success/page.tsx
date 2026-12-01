"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Users } from "lucide-react";
import { useAuth } from "../../../lib/auth";

export default function CustomerSuccessDashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => { if (!loading && (!user || !["admin", "super_admin"].includes(String(user.role).toLowerCase()))) router.replace("/login"); }, [user, loading, router]);
  if (loading || !user || !["admin", "super_admin"].includes(String(user.role).toLowerCase())) return <main className="p-8 text-sm text-slate-500">Checking administrative access…</main>;
  return <main className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
    <header className="flex items-center gap-3"><Users className="h-7 w-7 text-slate-500"/><div><h1 className="text-2xl font-bold">Customer Success</h1><p className="text-sm text-slate-500">Onboarding, account health and retention</p></div></header>
    <section className="rounded-2xl border border-amber-300/40 bg-amber-50 p-5 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100"><div className="flex items-start gap-3"><AlertTriangle className="mt-1 h-5 w-5"/><div><h2 className="font-semibold">Customer health data is not connected</h2><p className="mt-2 text-sm">The former page used an in-memory sample store and displayed synthetic organizations, health scores, churn risks and investigator counts. Those values have been removed. No customer success metrics are reported until an authoritative tenant-scoped data source is connected.</p></div></div></section>
    <div className="flex flex-wrap gap-4 text-sm"><Link className="underline" href="/admin/commercial">Commercial account status</Link><Link className="underline" href="/admin/institutions">Institution onboarding</Link><Link className="underline" href="/admin/users">User governance status</Link></div>
  </main>;
}
