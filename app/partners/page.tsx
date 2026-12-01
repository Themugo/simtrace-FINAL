"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Legacy URL retained as a compatibility alias; institutional onboarding is now canonical. */
export default function LegacyPartnerportalRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace("/institutional"); }, [router]);
  return <main style={{ minHeight: "50vh", display: "grid", placeItems: "center", padding: 24, color: "#0f172a" }}><p>Opening the SIMTRACE institutional portal… <a href="/institutional">Continue</a></p></main>;
}
