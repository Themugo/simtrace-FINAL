"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function LegacyReportRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace("/recovery"); }, [router]);
  return <div style={{ maxWidth: 720, margin: "3rem auto", padding: "1rem", color: "var(--text2)" }}>Opening the owner-authorized lost-device recovery workspace…</div>;
}
