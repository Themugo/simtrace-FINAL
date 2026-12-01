"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { api } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";

type EventRow={_id:string;actorId?:string;deviceId?:string;action:string;resourceId?:string;purpose?:string;outcome?:string;createdAt:string};
const panel:CSSProperties={background:"var(--surface)",border:"1px solid var(--border)",borderRadius:12,padding:"1rem",marginBottom:"1rem"};
export default function AdminLocationPage(){
 const {user,loading}=useAuth();const router=useRouter();
 const [providers,setProviders]=useState<any[]>([]);const [events,setEvents]=useState<EventRow[]>([]);
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 async function load(){const [p,a]=await Promise.all([api.get("/api/location/providers/status"),api.get("/api/location/admin/audit")]);setProviders(p.providers||[]);setEvents(a.events||[]);}
 useEffect(()=>{if(!loading&&!user)router.push("/login");if(user&& !["admin","super_admin"].includes(String((user as any).role).toLowerCase()))router.push("/");if(user&&["admin","super_admin"].includes(String((user as any).role).toLowerCase()))load().catch((e:any)=>setError(e.message||"Unable to load location audit."));},[user,loading]);
 async function setHold(id:string,held:boolean){const reason=window.prompt(held?"Reason for applying legal hold (minimum 10 characters):":"Reason for releasing legal hold (minimum 10 characters):");if(!reason||reason.trim().length<10)return;setBusy(true);setError("");setNotice("");try{await api.patch(`/api/location/admin/records/${id}/legal-hold`,{held,reason});setNotice(held?"Legal hold applied.":"Legal hold released.");await load();}catch(e:any){setError(e.message||"Unable to update legal hold.");}finally{setBusy(false);}}
 if(loading||!user)return <main style={{padding:"2rem"}}>Loading…</main>;
 if(!["admin","super_admin"].includes(String((user as any).role).toLowerCase()))return null;
 return <main style={{maxWidth:1100,margin:"0 auto",padding:"2rem 1rem",color:"var(--text)"}}>
  <h1>Location governance</h1><p>Administrative visibility is limited to provider status and access-audit metadata. This page does not expose private coordinates or location history.</p>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  <section style={panel}><h2>Provider status</h2>{providers.map(p=><article key={p.id} style={{padding:".65rem 0",borderTop:"1px solid var(--border)"}}><strong>{p.id}</strong><p>Status: {p.state} {p.platform?`· ${p.platform}`:""} {p.requiresDevicePermissions?"· OS permission required":""}</p></article>)}</section>
  <section style={panel}><h2>Recent location-access audit</h2>{events.length===0?<p>No location audit events.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse"}}><thead><tr><th align="left">Time</th><th align="left">Action</th><th align="left">Purpose</th><th align="left">Outcome</th><th align="left">Resource</th><th align="left">Legal hold</th></tr></thead><tbody>{events.map(e=><tr key={e._id}><td>{new Date(e.createdAt).toLocaleString()}</td><td>{e.action}</td><td>{e.purpose||"—"}</td><td>{e.outcome||"—"}</td><td>{e.resourceId||"—"}</td><td>{e.resourceId&&e.action==="LOCATION_COLLECTED"?<><button disabled={busy} onClick={()=>setHold(e.resourceId!,true)}>Apply</button> <button disabled={busy} onClick={()=>setHold(e.resourceId!,false)}>Release</button></>:"—"}</td></tr>)}</tbody></table></div>}</section>
 </main>;
}
