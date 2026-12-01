"use client";

import React, { useEffect, useState } from "react";
import { BrainCircuit, LockKeyhole, ShieldCheck, RefreshCw, AlertTriangle } from "lucide-react";
import { api } from "../../../lib/api";

type Governance = { provider: { activeProvider: string; externalProvidersEnabled: boolean; externalDataTransferAllowed: boolean; reason: string }; capabilities: Array<{ id: string; label: string; risk: string; enabled: boolean; humanReviewRequired: boolean; source: string }>; policies: Record<string, unknown> };

export default function AIGovernancePage() {
  const [data, setData] = useState<Governance | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  async function load() {
    setLoading(true); setError("");
    try { const response = await api.aiGovernance(); setData(response.data); }
    catch (e: any) { setError(e?.message || "Unable to load AI governance configuration. An authorised administrator is required."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  return <main className="min-h-screen bg-slate-950 p-4 text-slate-100 md:p-6">
    <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-5"><div><div className="flex items-center gap-2"><BrainCircuit className="h-6 w-6 text-indigo-300" /><h1 className="text-2xl font-bold">AI Governance</h1></div><p className="mt-1 text-sm text-slate-400">Provider posture, enabled capabilities and human-review policy.</p></div><button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm"><RefreshCw className="h-4 w-4" /> Refresh</button></header>
    {error && <div className="mb-4 flex gap-2 rounded-lg border border-rose-800 bg-rose-950/30 p-3 text-sm text-rose-200"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</div>}
    {loading ? <p className="text-sm text-slate-500">Loading governance status…</p> : data && <>
      <section className="mb-5 rounded-xl border border-emerald-900 bg-emerald-950/20 p-4"><div className="flex items-center gap-2 text-emerald-200"><LockKeyhole className="h-5 w-5" /><h2 className="font-semibold">External AI processing is disabled</h2></div><p className="mt-2 text-sm text-slate-300">Active engine: <strong>{data.provider.activeProvider}</strong></p><p className="mt-1 text-xs text-slate-400">{data.provider.reason}</p><div className="mt-3 flex flex-wrap gap-2 text-xs"><span className="rounded border border-emerald-800 px-2 py-1">External providers: {data.provider.externalProvidersEnabled ? "Enabled" : "Disabled"}</span><span className="rounded border border-emerald-800 px-2 py-1">External data transfer: {data.provider.externalDataTransferAllowed ? "Allowed" : "Blocked"}</span></div></section>
      <section className="mb-5 rounded-xl border border-slate-800 bg-slate-900 p-4"><h2 className="mb-3 font-semibold">Capability registry</h2><div className="grid grid-cols-1 gap-3 md:grid-cols-2">{data.capabilities.map((item) => <div key={item.id} className="rounded-lg border border-slate-800 bg-slate-950 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{item.label}</strong><span className="rounded border border-slate-700 px-2 py-0.5 text-[10px] uppercase text-slate-300">{item.risk} risk</span></div><p className="mt-2 text-xs text-slate-400">{item.source}</p><div className="mt-3 flex items-center gap-2 text-xs"><span className={item.enabled ? "text-emerald-300" : "text-rose-300"}>{item.enabled ? "Enabled" : "Disabled"}</span><span className="text-slate-600">·</span><span className="text-slate-400">{item.humanReviewRequired ? "Independent review required" : "No independent review required"}</span></div></div>)}</div></section>
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4"><div className="mb-3 flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-indigo-300" /><h2 className="font-semibold">Enforced governance policies</h2></div><ul className="space-y-2 text-sm text-slate-300">{Object.entries(data.policies).map(([key, value]) => <li key={key} className="flex flex-wrap justify-between gap-3 border-b border-slate-800 pb-2"><span className="text-slate-400">{key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}</span><strong className="text-right">{String(value)}</strong></li>)}</ul><p className="mt-3 text-xs text-slate-500">This console is read-only in this release. Provider activation and capability-policy changes require a separately reviewed configuration workflow; adding a key cannot activate external processing.</p></section>
    </>}
  </main>;
}
