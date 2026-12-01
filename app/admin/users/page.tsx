"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Users } from "lucide-react";
import { useAuth } from "../../../lib/auth";

export default function AdminUsersPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && (!user || !["admin", "super_admin"].includes(String(user.role).toLowerCase()))) router.replace("/login");
  }, [user, loading, router]);

  if (loading || !user || !["admin", "super_admin"].includes(String(user.role).toLowerCase())) return <main className="p-8 text-sm text-slate-500">Checking administrative access…</main>;

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
      <header className="flex items-center gap-3"><Users className="h-7 w-7 text-slate-500" /><div><h1 className="text-2xl font-bold">User Governance</h1><p className="text-sm text-slate-500">Account directory and privileged role management</p></div></header>
      <section className="rounded-2xl border border-amber-300/40 bg-amber-50 p-5 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
        <div className="flex items-start gap-3"><AlertTriangle className="mt-1 h-5 w-5 shrink-0" /><div><h2 className="font-semibold">Authoritative user directory is not connected</h2><p className="mt-2 text-sm">The former page displayed synthetic police, telecom and administrator accounts and local-only role buttons. Those records have been removed. This page will not provision users or change roles until a tenant-scoped, audited backend user-governance API is mounted and certified.</p></div></div>
      </section>
      <section className="rounded-xl border border-slate-200 p-5 dark:border-slate-700"><h2 className="font-semibold">Available canonical workflows</h2><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Institutional staff should be invited and assigned institution-scoped roles through the verified institutional membership workflow. Platform-wide role governance remains a release gap.</p><div className="mt-4 flex flex-wrap gap-4 text-sm"><Link href="/admin/institutions" className="underline">Institution management</Link><Link href="/admin" className="underline">Admin console</Link></div></section>
    </main>
  );
}
