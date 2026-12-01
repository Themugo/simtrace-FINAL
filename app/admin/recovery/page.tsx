"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { api } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";

type Report = { id: string; caseReference: string; deviceId: string; verifiedOwnerId?: string; classification: string; description: string; status: string; assignedReviewerId?: string; createdAt: string; lastKnownAt?: string; evidenceIds?: string[]; resolutionNote?: string; reviewerNotes?: string; history?: Array<{ action: string; occurredAt: string; reason?: string }> };
const box: CSSProperties = { border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface)", padding: 14 };
export default function AdminRecoveryPage() {
  const { user, loading } = useAuth(); const router = useRouter();
  const [reports,setReports]=useState<Report[]>([]); const [status,setStatus]=useState("all"); const [error,setError]=useState(""); const [busy,setBusy]=useState(false);
  async function load(){ const data=await api.get(`/api/recovery/admin/reports?status=${status}`); setReports(Array.isArray(data)?data:[]); }
  useEffect(()=>{ if(!loading && !user) router.push("/login"); if(user) load().catch((e:any)=>setError(e.message||"Unable to load review queue.")); },[user,loading,status]);
  async function downloadEvidence(caseId: string, evidenceId: string) {
    setBusy(true); setError("");
    try {
      const result = await api.post(`/api/recovery/admin/reports/${caseId}/evidence/${evidenceId}/download`, {});
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (e: any) { setError(e.message || "Private evidence download is unavailable."); }
    finally { setBusy(false); }
  }
  async function action(id:string,kind:string){
    const reason=window.prompt(kind==="assign"?"Assign this case to your reviewer account? Enter a short note or reason:":"Enter the reason for this action:");
    if(reason===null) return;
    setBusy(true); setError("");
    try{
      if(kind==="assign") await api.post(`/api/recovery/admin/reports/${id}/assign`,{reviewerId:user?.id});
      else await api.post(`/api/recovery/admin/reports/${id}/${kind}`,{reason});
      await load();
    }catch(e:any){setError(e.message||"Action failed.");}finally{setBusy(false);}
  }
  if(loading) return <div style={{maxWidth:1100,margin:"2rem auto",padding:16}}>Loading…</div>;
  return <main style={{maxWidth:1100,margin:"2rem auto",padding:"0 1rem 3rem"}}>
    <div style={{color:"var(--sky)",fontSize:".75rem",fontWeight:800,letterSpacing:".12em"}}>SIMTRACE OPERATIONS</div>
    <h1>Lost-device recovery review</h1>
    <p style={{color:"var(--text2)"}}>Restricted case queue for authorized reviewers. Sensitive precise location is not included in this queue.</p>
    {error&&<div role="alert" style={{...box,borderColor:"var(--rose)",color:"var(--rose)"}}>{error}</div>}
    <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",margin:"1rem 0"}}>
      <label>Case status <select value={status} onChange={e=>setStatus(e.target.value)} style={{padding:8,background:"var(--bg)",color:"var(--text)",border:"1px solid var(--border)",borderRadius:8}}>
        {["all","ACTIVE","UNDER_REVIEW","RECOVERY_REPORTED","AWAITING_OWNER_CONFIRMATION","ESCALATED","RECOVERED_CONFIRMED","CLOSED","WITHDRAWN","REJECTED"].map(s=><option key={s} value={s}>{s}</option>)}
      </select></label><button className="btn-ghost" onClick={()=>load()}>Refresh</button>
    </div>
    <div style={{display:"grid",gap:12}}>
      {reports.length===0&&<div style={box}>No cases found for this filter.</div>}
      {reports.map(r=><article key={r.id} style={box}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
          <div><strong>{r.caseReference}</strong><div style={{fontSize:".8rem",color:"var(--text2)"}}>{r.classification.replaceAll("_"," ")} · {new Date(r.createdAt).toLocaleString()}</div></div>
          <strong>{r.status.replaceAll("_"," ")}</strong>
        </div>
        <p>{r.description}</p>
        <div style={{fontSize:".78rem",color:"var(--text2)"}}>Device: {r.deviceId} · Assigned reviewer: {r.assignedReviewerId||"Unassigned"} · Evidence records: {(r.evidenceIds||[]).length}</div>
        {r.lastKnownAt && <div style={{fontSize:".78rem",color:"var(--text2)"}}>Last known time: {new Date(r.lastKnownAt).toLocaleString()}</div>}
        {(r.evidenceIds || []).length > 0 && <div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:8}}>{r.evidenceIds!.map(id=><button key={id} className="btn-ghost" disabled={busy} onClick={()=>downloadEvidence(r.id,id)}>Open private evidence · {id.slice(-6)}</button>)}</div>}
        {r.reviewerNotes && <p><strong>Latest reviewer note:</strong> {r.reviewerNotes}</p>}
        {(r.history || []).slice(-5).map((h,i)=><div key={i} style={{fontSize:".75rem",color:"var(--text2)"}}>{h.action.replaceAll("_"," ")} · {new Date(h.occurredAt).toLocaleString()}{h.reason ? ` — ${h.reason}` : ""}</div>)}
        {["ACTIVE","UNDER_REVIEW","RECOVERY_REPORTED","AWAITING_OWNER_CONFIRMATION","ESCALATED"].includes(r.status)&&<div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}>
          <button disabled={busy} className="btn-ghost" onClick={()=>action(r.id,"assign")}>Assign to me</button>
          <button disabled={busy} className="btn-ghost" onClick={()=>action(r.id,"request-information")}>Request information</button>
          <button disabled={busy} className="btn-ghost" onClick={()=>action(r.id,"escalate")}>Escalate</button>
          <button disabled={busy} className="btn-ghost" onClick={()=>action(r.id,"reject")}>Reject report</button>
          <button disabled={busy} className="btn-primary" onClick={()=>action(r.id,"close")}>Close after review</button>
        </div>}
      </article>)}
    </div>
  </main>;
}
