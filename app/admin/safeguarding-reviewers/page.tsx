'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';

type Grant = { reviewerUserId:string; grantedByUserId:string; reason:string; active:boolean; grantedAt:string; expiresAt:string };
export default function SafeguardingReviewersPage(){
  const {user,loading}=useAuth();const router=useRouter();
  const [grants,setGrants]=useState<Grant[]>([]);const [reviewerUserId,setReviewerUserId]=useState('');const [reason,setReason]=useState('');const [days,setDays]=useState(30);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [message,setMessage]=useState('');
  async function load(){const r=await api.get('/api/family-safety/admin/safeguarding-reviewers');setGrants(r.grants||[]);}
  useEffect(()=>{if(!loading&&String(user?.role||'').toLowerCase()!=='super_admin')router.replace('/personal');if(user?.role==='super_admin')load().catch((e:any)=>setError(e.message));},[user,loading,router]);
  async function grant(e:FormEvent){e.preventDefault();setBusy(true);setError('');setMessage('');try{await api.post('/api/family-safety/admin/safeguarding-reviewers',{reviewerUserId:reviewerUserId.trim(),reason:reason.trim(),expiresAt:new Date(Date.now()+days*86400000).toISOString()});setReviewerUserId('');setReason('');setMessage('Safeguarding review authority granted.');await load();}catch(e:any){setError(e.message||'Grant could not be saved.');}finally{setBusy(false);}}
  async function revoke(id:string){if(!window.confirm('Revoke this safeguarding review grant immediately?'))return;setBusy(true);setError('');try{await api.del(`/api/family-safety/admin/safeguarding-reviewers/${id}`);setMessage('Reviewer authority revoked.');await load();}catch(e:any){setError(e.message||'Grant could not be revoked.');}finally{setBusy(false);}}
  if(loading||!user)return <main style={{padding:24}}>Loading governance controls…</main>;if(user.role!=='super_admin')return null;
  return <main style={{maxWidth:900,margin:'32px auto',padding:20,display:'grid',gap:18}}>
    <header><div style={{fontSize:11,fontWeight:800,letterSpacing:'.12em',color:'#0f8b83'}}>SUPER ADMIN GOVERNANCE</div><h1 style={{fontSize:30,margin:'8px 0'}}>Safeguarding reviewer access</h1><p className="text-muted">Delegate safeguarding review to an existing admin account for a limited period. This grant does not create an admin account or grant unrelated platform privileges.</p></header>
    <form className="card" onSubmit={grant} style={{padding:22,borderRadius:16,display:'grid',gap:12}}>
      <h2>Grant reviewer authority</h2><label>Existing admin account ID<input value={reviewerUserId} onChange={e=>setReviewerUserId(e.target.value)} required placeholder="Admin account ID" /></label>
      <label>Reason for delegation<textarea value={reason} onChange={e=>setReason(e.target.value)} required minLength={20} maxLength={500} rows={3} placeholder="Explain the operational need and responsibility." /></label>
      <label>Grant duration<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>7 days</option><option value={30}>30 days</option><option value={60}>60 days</option><option value={90}>90 days</option></select></label>
      {error&&<p role="alert" style={{color:'var(--rose)'}}>{error}</p>}{message&&<p role="status" style={{color:'var(--emerald)'}}>{message}</p>}
      <button className="btn-primary" disabled={busy||reviewerUserId.trim().length<12||reason.trim().length<20}>{busy?'Saving…':'Grant safeguarding review access'}</button>
    </form>
    <section className="card" style={{padding:22,borderRadius:16,display:'grid',gap:12}}><h2>Reviewer grants</h2>{grants.length===0?<p className="text-muted">No reviewer grants recorded.</p>:grants.map(g=><div key={g.reviewerUserId} style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',borderBottom:'1px solid var(--border)',padding:'10px 0'}}><div><strong>{g.reviewerUserId}</strong><p className="text-muted">{g.reason}</p><small className="text-muted">{g.active&&new Date(g.expiresAt)>new Date()?'Active':'Inactive'} · expires {new Date(g.expiresAt).toLocaleString()}</small></div>{g.active&&new Date(g.expiresAt)>new Date()&&<button className="btn-ghost" disabled={busy} onClick={()=>void revoke(g.reviewerUserId)}>Revoke</button>}</div>)}</section>
  </main>;
}
