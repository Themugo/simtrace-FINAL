"use client";

import Link from "next/link";

export default function EvidenceDetailPage() {
  return <main style={{ maxWidth: 760, margin: "3rem auto", padding: "1.5rem" }}>
    <h1>Evidence detail</h1>
    <p>This legacy detail route no longer displays sample evidence, fabricated hashes, simulated custody entries or pretend verification results.</p>
    <p>Open the authenticated evidence workspace to select a registered device and retrieve its actual evidence and custody records from the backend.</p>
    <Link href="/evidence">Open evidence workspace</Link>
  </main>;
}
