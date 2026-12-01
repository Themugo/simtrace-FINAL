"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, BrainCircuit, CheckCircle2, ClipboardCheck, Clock3, FileSearch, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { api } from "../../lib/api";

type Capability = { id: string; label: string; risk: "low" | "medium" | "high"; source: string; enabled: boolean; description: string; humanReviewRequired: boolean };
type Analysis = { _id: string; capability: string; summary: string; risk: string; validationState: string; validationMessages: string[]; reviewState: string; observations: Array<{ kind: string; text: string; sourceRefs: string[]; truthState: string }>; sourceReferences: Array<{ type: string; id: string; label?: string }>; confidence: { kind: string; label: string }; limitations: string[]; createdAt: string };
type ReviewDecision = "accept" | "reject" | "request_more_information" | "escalate";

const purposeByCapability: Record<string, string> = {
  incident_summary: "investigation",
  device_event_analysis: "security",
  location_summary: "recovery",
  evidence_summary: "investigation",
  family_safety_summary: "operations",
  institutional_request_summary: "compliance",
  operational_summary: "operations",
};

const APIError = ({ children }: { children: React.ReactNode }) => <div className="rounded-lg border border-rose-800 bg-rose-950/40 p-3 text-sm text-rose-200">{children}</div>;

export default function AiCenterPage() {
  const [capabilities, setCapabilities] = useState<Capability[]>([]);
  const [metrics, setMetrics] = useState({ total: 0, validated: 0, pendingReview: 0, rejected: 0, failed: 0 });
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [reviews, setReviews] = useState<Analysis[]>([]);
  const [reviewHistory, setReviewHistory] = useState<any[]>([]);
  const [selected, setSelected] = useState<Analysis | null>(null);
  const [capability, setCapability] = useState("incident_summary");
  const [sourceId, setSourceId] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [purpose, setPurpose] = useState("investigation");
  const [reviewNotes, setReviewNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedCapability = useMemo(() => capabilities.find((item) => item.id === capability), [capabilities, capability]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [catalogResponse, overviewResponse, analysisResponse] = await Promise.all([api.aiCapabilities(), api.aiOverview(), api.aiAnalyses()]);
      setCapabilities(catalogResponse.data?.capabilities || []);
      setMetrics(overviewResponse.data?.metrics || { total: 0, validated: 0, pendingReview: 0, rejected: 0, failed: 0 });
      setAnalyses(analysisResponse.data?.analyses || []);
      try {
        const queueResponse = await api.aiReviewQueue();
        setReviews(queueResponse.data?.reviews || []);
      } catch {
        setReviews([]);
      }
    } catch (err: any) {
      setError(err?.message || "Unable to load governed AI data. Confirm that you are signed in and the AI API is available.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!selected?._id) { setReviewHistory([]); return; }
    api.aiReviewHistory(selected._id).then((response) => setReviewHistory(response.data?.reviews || [])).catch(() => setReviewHistory([]));
  }, [selected?._id]);

  function changeCapability(value: string) {
    setCapability(value);
    setPurpose(purposeByCapability[value] || "investigation");
  }

  async function runAnalysis(event: React.FormEvent) {
    event.preventDefault();
    if (capability !== "operational_summary" && !sourceId.trim()) { setError("Enter the source record ID to analyse."); return; }
    if (capability === "institutional_request_summary" && !partnerId.trim()) { setError("Enter the verified institutional partner ID."); return; }
    setSubmitting(true); setError(""); setNotice("");
    try {
      const idempotencyKey = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${sourceId.trim()}`;
      const response = await api.createAIAnalysis({ capability, ...(capability !== "operational_summary" ? { sourceId: sourceId.trim() } : {}), purpose, ...(partnerId.trim() ? { partnerId: partnerId.trim() } : {}) }, idempotencyKey);
      const analysis = response.data?.analysis as Analysis;
      setSelected(analysis);
      setNotice("Analysis completed. Review its source references, validation status and limitations before relying on it.");
      await refresh();
    } catch (err: any) {
      setError(err?.message || "Analysis could not be completed.");
    } finally { setSubmitting(false); }
  }

  async function submitReview(decision: ReviewDecision) {
    if (!selected || !reviewNotes.trim()) { setError("A review note is required for every human decision."); return; }
    setSubmitting(true); setError(""); setNotice("");
    try {
      await api.decideAIReview(selected._id, decision, reviewNotes.trim());
      setNotice("Human review decision recorded. The original AI output remains unchanged and separately auditable.");
      setReviewNotes(""); setSelected(null);
      await refresh();
    } catch (err: any) { setError(err?.message || "The review decision could not be saved."); }
    finally { setSubmitting(false); }
  }

  const riskTone = (risk: string) => risk === "high" ? "text-rose-300 border-rose-700 bg-rose-950/30" : risk === "medium" ? "text-amber-300 border-amber-700 bg-amber-950/30" : "text-emerald-300 border-emerald-700 bg-emerald-950/30";

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-slate-100 md:p-6">
      <header className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-800 pb-5 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-2"><BrainCircuit className="h-6 w-6 text-indigo-300" /><h1 className="text-2xl font-bold">SIMTRACE Intelligence Centre</h1></div>
          <p className="mt-1 max-w-3xl text-sm text-slate-400">Source-grounded analysis, explainable observations and accountable human review. No autonomous enforcement or external AI processing.</p>
        </div>
        <button onClick={() => void refresh()} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-900 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh live data</button>
      </header>

      {error && <div className="mb-4"><APIError>{error}</APIError></div>}
      {notice && <div className="mb-4 rounded-lg border border-emerald-800 bg-emerald-950/30 p-3 text-sm text-emerald-200">{notice}</div>}

      <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          ["Analyses", metrics.total, Activity], ["Validated", metrics.validated, ShieldCheck], ["Awaiting review", metrics.pendingReview, Clock3], ["Rejected", metrics.rejected, XCircle], ["Failed", metrics.failed, AlertTriangle],
        ].map(([label, value, Icon]: any) => <div key={label} className="rounded-xl border border-slate-800 bg-slate-900 p-4"><div className="flex items-center justify-between text-slate-400"><span className="text-xs">{label}</span><Icon className="h-4 w-4" /></div><div className="mt-2 text-2xl font-semibold">{loading ? "—" : value}</div></div>)}
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 xl:col-span-1">
          <div className="mb-4 flex items-center gap-2"><FileSearch className="h-5 w-5 text-indigo-300" /><h2 className="font-semibold">Run a governed analysis</h2></div>
          <form onSubmit={runAnalysis} className="space-y-3">
            <label className="block text-xs text-slate-400">Analysis capability<select value={capability} onChange={(e) => changeCapability(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100">{capabilities.filter((item) => item.enabled).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            {selectedCapability && <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-400"><div className="mb-1 flex flex-wrap items-center gap-2"><span className={`rounded border px-2 py-0.5 uppercase ${riskTone(selectedCapability.risk)}`}>{selectedCapability.risk} risk</span><span>{selectedCapability.humanReviewRequired ? "Independent review required for organisation analyses" : "Informational workflow"}</span></div>{selectedCapability.description}<div className="mt-2">Source: {selectedCapability.source}</div></div>}
            {capability !== "operational_summary" && <label className="block text-xs text-slate-400">Source record ID<input value={sourceId} onChange={(e) => setSourceId(e.target.value)} required maxLength={160} placeholder="Paste an authorised record ID" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100 placeholder:text-slate-600" /></label>}
            {capability === "operational_summary" && <p className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-400">This analysis automatically uses the organisation identity in your signed session. No source ID is required.</p>}
            {capability === "institutional_request_summary" && <label className="block text-xs text-slate-400">Institution partner ID<input value={partnerId} onChange={(e) => setPartnerId(e.target.value)} required maxLength={160} placeholder="Verified partner ID" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100" /></label>}
            <label className="block text-xs text-slate-400">Declared purpose<select value={purpose} onChange={(e) => setPurpose(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100"><option value="investigation">Investigation</option><option value="security">Security</option><option value="recovery">Recovery</option><option value="compliance">Compliance</option><option value="operations">Operations</option><option value="fraud">Fraud review</option></select></label>
            <button disabled={submitting || loading || !capabilities.length} className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50">{submitting ? "Processing…" : "Run analysis"}</button>
            <p className="text-[11px] leading-relaxed text-slate-500">The service checks source ownership, consent or organisation permissions on the server. The browser cannot override these checks.</p>
          </form>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">Recent analysis records</h2><span className="text-xs text-slate-500">Live API data · newest first</span></div>
          {loading ? <p className="text-sm text-slate-500">Loading analysis records…</p> : analyses.length === 0 ? <div className="rounded-lg border border-dashed border-slate-700 p-8 text-center text-sm text-slate-400">No analysis records exist in this authorised account or organisation scope yet.</div> : <div className="space-y-2">{analyses.map((item) => <button key={item._id} onClick={() => setSelected(item)} className={`w-full rounded-lg border p-3 text-left transition ${selected?._id === item._id ? "border-indigo-500 bg-indigo-950/30" : "border-slate-800 bg-slate-950 hover:border-slate-600"}`}><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-medium">{item.capability.replaceAll("_", " ")}</span><span className={`rounded border px-2 py-0.5 text-[10px] uppercase ${riskTone(item.risk)}`}>{item.risk} risk</span></div><p className="mt-1 line-clamp-2 text-xs text-slate-400">{item.summary}</p><div className="mt-2 flex flex-wrap gap-3 text-[10px] text-slate-500"><span>Validation: {item.validationState}</span><span>Review: {item.reviewState}</span><span>{new Date(item.createdAt).toLocaleString()}</span></div></button>)}</div>}
        </section>
      </div>

      {selected && <section className="mt-5 rounded-xl border border-indigo-900/70 bg-slate-900 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Analysis explanation</h2><button onClick={() => setSelected(null)} className="text-xs text-slate-400 hover:text-white">Close</button></div>
        <p className="text-sm text-slate-200">{selected.summary}</p>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-lg bg-slate-950 p-3"><h3 className="mb-2 text-xs font-semibold uppercase text-slate-400">Validation</h3><p className="text-xs">{selected.validationState}</p>{selected.validationMessages?.map((message, index) => <p key={index} className="mt-1 text-xs text-slate-400">{message}</p>)}</div>
          <div className="rounded-lg bg-slate-950 p-3"><h3 className="mb-2 text-xs font-semibold uppercase text-slate-400">Confidence and limitations</h3><p className="text-xs text-slate-300">{selected.confidence?.label}</p>{selected.limitations?.map((message, index) => <p key={index} className="mt-1 text-xs text-slate-400">• {message}</p>)}</div>
        </div>
        <div className="mt-3"><h3 className="mb-2 text-xs font-semibold uppercase text-slate-400">Observations and supporting source references</h3><div className="space-y-2">{selected.observations?.map((item, index) => <div key={index} className="rounded-lg border border-slate-800 bg-slate-950 p-3"><div className="mb-1 flex flex-wrap gap-2 text-[10px] uppercase text-indigo-300"><span>{item.kind.replaceAll("_", " ")}</span><span>· {item.truthState}</span></div><p className="text-xs text-slate-200">{item.text}</p><p className="mt-2 break-all text-[10px] text-slate-500">Source IDs: {item.sourceRefs.join(", ") || "None"}</p></div>)}</div></div>
        {reviewHistory.length > 0 && <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950 p-3"><h3 className="mb-2 text-xs font-semibold uppercase text-slate-400">Human review history</h3>{reviewHistory.map((entry, index) => <div key={entry._id || index} className="border-b border-slate-800 py-2 text-xs last:border-0"><div className="flex flex-wrap justify-between gap-2"><strong>{entry.decision}</strong><span className="text-slate-500">{new Date(entry.createdAt).toLocaleString()}</span></div><p className="mt-1 text-slate-400">{entry.notes}</p><p className="mt-1 break-all text-[10px] text-slate-600">Original output SHA-256: {entry.originalOutputHash}</p></div>)}</div>}
        {selected.reviewState === "pending" && <div className="mt-4 rounded-lg border border-amber-800 bg-amber-950/20 p-3"><div className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-200"><ClipboardCheck className="h-4 w-4" /> Independent human review required</div><p className="mb-3 text-xs text-slate-400">The requester cannot review their own output. An authorised reviewer in the same organisation must record a reasoned decision.</p><textarea value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} maxLength={3000} rows={3} placeholder="Explain the basis for the review decision…" className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-100" /><div className="mt-2 flex flex-wrap gap-2"><button disabled={submitting} onClick={() => void submitReview("accept")} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold disabled:opacity-50">Accept</button><button disabled={submitting} onClick={() => void submitReview("request_more_information")} className="rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold disabled:opacity-50">Request more information</button><button disabled={submitting} onClick={() => void submitReview("escalate")} className="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-semibold disabled:opacity-50">Escalate</button><button disabled={submitting} onClick={() => void submitReview("reject")} className="rounded-lg bg-rose-800 px-3 py-2 text-xs font-semibold disabled:opacity-50">Reject</button></div></div>}
      </section>}

      <section className="mt-5 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Human review queue</h2><span className="text-xs text-slate-500">{reviews.length} pending</span></div>
        {reviews.length === 0 ? <p className="text-xs text-slate-500">No review items are available in your authorised organisation scope, or your role does not include review permission.</p> : <div className="grid grid-cols-1 gap-2 md:grid-cols-2">{reviews.map((item) => <button key={item._id} onClick={() => setSelected(item)} className="rounded-lg border border-amber-900/70 bg-amber-950/10 p-3 text-left"><div className="text-xs font-semibold text-amber-200">{item.capability.replaceAll("_", " ")}</div><p className="mt-1 line-clamp-2 text-xs text-slate-300">{item.summary}</p><p className="mt-2 text-[10px] text-slate-500">Select to inspect the explanation and record a decision</p></button>)}</div>}
      </section>

      <footer className="mt-6 flex items-start gap-2 border-t border-slate-800 pt-4 text-[11px] leading-relaxed text-slate-500"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> SIMTRACE deterministic intelligence is a decision-support system. Its outputs are not findings of guilt, identity verification, forensic authentication, physical presence, legal authority or permission to disclose data.</footer>
    </main>
  );
}
