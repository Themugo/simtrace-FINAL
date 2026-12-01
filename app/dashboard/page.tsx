"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../lib/auth";

/** Compatibility entry: route users to the authenticated canonical workspace. */
export default function DashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login");
    else if (["admin", "super_admin"].includes(String(user.role).toLowerCase())) router.replace("/admin");
    else router.replace("/personal");
  }, [user, loading, router]);
  return <main className="p-8 text-sm text-slate-500">Opening your SIMTRACE workspace…</main>;
}
