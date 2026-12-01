"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, FileCheck, ShieldAlert } from "lucide-react";
import { useAuth } from "../../../lib/auth";

export default function ComplianceDashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && (!user || !["admin", "super_admin"].includes(String(user.role).toLowerCase()))) router.replace("/login");
  }, [user, loading, router]);

  if (loading || !user || !["admin", "super_admin"].includes(String(user.role).toLowerCase())) return <div className="p-8 text-sm text-slate-500">Checking administrative access…</div>;

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <header className="rounded-2xl border border-amber-300/40 bg-amber-50 p-5 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
        <div className="flex items-center gap-3"><AlertTriangle className="h-6 w-6" /><h1 className="text-xl font-bold">Compliance and Security Review Desk</h1></div>
        <p className="mt-2 text-sm">No sample audit events, synthetic event counts or fabricated integrity percentages are displayed. Connect the authoritative audit and evidence services before treating this page as an operational audit stream.</p>
      </header>
      <section className="grid gap-4 md:grid-cols-2">
        <article className="rounded-xl border border-slate-200 p-5 dark:border-slate-700"><FileCheck className="h-6 w-6 text-slate-500" /><h2 className="mt-3 font-semibold">Runtime audit data</h2><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Live audit events and cryptographic integrity verification have not been connected and independently tested in this dashboard.</p><Link className="mt-4 inline-block text-sm underline" href="/admin/audit-logs">Open audit log area</Link></article>
        <article className="rounded-xl border border-slate-200 p-5 dark:border-slate-700"><ShieldAlert className="h-6 w-6 text-slate-500" /><h2 className="mt-3 font-semibold">Independent assurance</h2><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Penetration testing, database RLS certification, privacy review and external compliance approvals remain outstanding.</p><Link className="mt-4 inline-block text-sm underline" href="/compliance">View compliance assessment</Link></article>
      </section>
    </main>
  );
}
