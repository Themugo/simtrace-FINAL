"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../../lib/auth";
export default function AdminRevenuePage(){
  const {user,loading}=useAuth(); const router=useRouter();
  useEffect(()=>{if(!loading){if(!user)router.replace("/login");else router.replace("/admin/commercial");}},[user,loading,router]);
  return <p className="p-8 text-sm text-slate-500">Opening the canonical commercial dashboard…</p>;
}
