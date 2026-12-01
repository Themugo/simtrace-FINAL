'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { api } from '../../lib/api';

type Props={title:string;description:string;endpoint?:string;mode?:'owner'|'admin'|'preview'};
export default function FederationWorkspace({title,description,endpoint='/api/federation/participants/me',mode='owner'}:Props){
 const {user,loading}=useAuth(); const [data,setData]=useState<any>(null); const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
 async function load(){setBusy(true);setError('');try{setData(await api.get(endpoint));}catch(e:any){setError(e?.message||'Federation service is unavailable.');}finally{setBusy(false)}}
 async function provision(){setBusy(true);setError('');try{await api.post('/api/federation/participants/me',{});await load();}catch(e:any){setError(e?.message||'Participant provisioning failed.');}finally{setBusy(false)}}
 useEffect(()=>{if(!loading&&user&&mode!=='preview')void load();},[loading,user,endpoint,mode]);
 return <main style={{maxWidth:1100,margin:'0 auto',padding:'32px 20px 60px',color:'#10243a'}}><div style={{fontSize:11,fontWeight:800,letterSpacing:'.14em',color:'#078b82',textTransform:'uppercase'}}>SIMTRACE · FEDERATED DETECTION</div><h1 style={{fontSize:30,fontWeight:900,margin:'10px 0'}}>{title}</h1><p style={{maxWidth:760,color:'#64748b',lineHeight:1.65}}>{description}</p>
 <section style={{border:'1px solid #e2e8f0',borderRadius:16,padding:20,marginTop:24,background:'#fff'}}><h2 style={{fontSize:17,fontWeight:800,marginTop:0}}>Connection and authorization</h2>{mode==='preview'?<p style={{color:'#9a6700',fontSize:13}}>Preview only — Authority Data Plane integration is not certified. No operational case, evidence or location data is loaded here.</p>:loading||busy?<p>Loading authenticated federation data…</p>:error?<><p style={{color:'#b42318'}}>{error}</p><button onClick={load} style={{padding:'9px 14px',borderRadius:9,border:'1px solid #cbd5e1',background:'#fff'}}>Retry</button></>:<pre style={{whiteSpace:'pre-wrap',fontSize:12,color:'#334155'}}>{JSON.stringify(data,null,2)}</pre>}</section>
 <p style={{fontSize:12,color:'#64748b',marginTop:18}}>Only approved participant capabilities are available. This workspace does not imply live telecom network access, remote device blocking, or universal detection coverage.</p></main>
}
