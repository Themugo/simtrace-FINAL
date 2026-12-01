'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';

export default function ImeiPolicyAdminPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [dailyLimit, setDailyLimit] = useState(5);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!loading && !['admin','super_admin'].includes(String(user?.role || '').toLowerCase())) router.replace('/login');
    if (user && ['admin','super_admin'].includes(String(user.role).toLowerCase())) api.get('/api/imei/policy').then((value:any)=>setDailyLimit(Number(value.dailyLimit || 5))).catch((e:any)=>setError(e.message));
  }, [user, loading, router]);
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try { const result = await api.put('/api/imei/policy', { dailyLimit }); setDailyLimit(result.dailyLimit); setMessage(`Personal IMEI allowance updated to ${result.dailyLimit} checks per account per UTC day.`); }
    catch (e:any) { setError(e.message || 'Policy could not be saved.'); }
    finally { setBusy(false); }
  }
  if (loading || !user) return <main style={{maxWidth:760,margin:'32px auto',padding:20}}>Loading administrator policy…</main>;
  if (!['admin','super_admin'].includes(String(user.role).toLowerCase())) return null;
  return <main style={{maxWidth:760,margin:'32px auto',padding:20,display:'grid',gap:18}}>
    <div><div style={{fontSize:11,fontWeight:800,letterSpacing:'.12em',color:'#0f8b83'}}>PLATFORM POLICY</div><h1 style={{fontSize:30,margin:'8px 0'}}>Personal IMEI verification limits</h1><p className="text-muted">Set the maximum number of personal-account IMEI lookups each account can perform per UTC day. Enforcement happens in the backend and applies across web and mobile clients.</p></div>
    <form onSubmit={save} className="card" style={{padding:24,borderRadius:16,display:'grid',gap:14}}>
      <label htmlFor="dailyLimit" style={{fontWeight:800}}>Daily checks per personal account</label>
      <input id="dailyLimit" type="number" min={1} max={100} step={1} value={dailyLimit} onChange={e=>setDailyLimit(Math.max(1,Math.min(100,Number(e.target.value))))} style={{maxWidth:180}} />
      <p className="text-muted" style={{fontSize:12}}>Allowed range: 1–100. Current default for a new installation: 5. Changing this value affects subsequent requests immediately.</p>
      {error && <p role="alert" style={{color:'var(--rose)'}}>{error}</p>}{message && <p role="status" style={{color:'var(--emerald)'}}>{message}</p>}
      <button className="btn-primary" type="submit" disabled={busy || !Number.isInteger(dailyLimit) || dailyLimit<1 || dailyLimit>100}>{busy?'Saving…':'Save verification policy'}</button>
    </form>
  </main>;
}
