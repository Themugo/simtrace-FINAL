"use client";
import { useEffect, useState, type FormEvent, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { api } from "../../lib/api";
import PersonalAccountNav from "../../components/PersonalAccountNav";
import { useAuth } from "../../lib/auth";

type Device={id?:string;_id?:string;make?:string;model?:string;deviceName?:string;ownershipVerificationStatus?:string;isOwner?:boolean};
type Consent={_id?:string;id?:string;deviceId:string;recipientId:string;purpose:string;scopes:string[];status:string;expiresAt:string};
const panel:CSSProperties={background:"var(--surface)",border:"1px solid var(--border)",borderRadius:14,padding:"1rem",marginBottom:"1rem"};
const field:CSSProperties={width:"100%",padding:".7rem",borderRadius:8,border:"1px solid var(--border)",background:"var(--bg)",color:"var(--text)"};
const scopes=["current","last_known","history","updates","background","share"];
export default function LocationPage(){
 const {user,loading}=useAuth();const router=useRouter();
 const [devices,setDevices]=useState<Device[]>([]);const [consents,setConsents]=useState<Consent[]>([]);
 const [deviceId,setDeviceId]=useState("");const [recipientId,setRecipientId]=useState("");
 const [purpose,setPurpose]=useState("personal_safety");const [selected,setSelected]=useState<string[]>(["current","updates"]);
 const [expiresAt,setExpiresAt]=useState(()=>new Date(Date.now()+24*3600000).toISOString().slice(0,16));
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 async function load(){const [d,c]=await Promise.all([api.get("/api/devices"),api.get("/api/location/consents")]);const owned=(Array.isArray(d)?d:[]).filter((x:Device)=>x.isOwner&&x.ownershipVerificationStatus==="verified");setDevices(owned);setConsents(c.consents||[]);if(!deviceId&&owned.length)setDeviceId(String(owned[0].id||owned[0]._id));}
 useEffect(()=>{if(!loading&&!user)router.push("/login");if(user)load().catch((e:any)=>setError(e.message||"Unable to load location permissions."));},[user,loading]);
 async function grant(e:FormEvent){e.preventDefault();setBusy(true);setError("");setNotice("");try{await api.post("/api/location/consents",{deviceId,recipientId,purpose,scopes:selected,expiresAt:new Date(expiresAt).toISOString()});setNotice("Location-sharing permission granted and recorded.");setRecipientId("");await load();}catch(e:any){setError(e.message||"Unable to grant permission.");}finally{setBusy(false);}}
 async function revoke(id:string){setBusy(true);setError("");try{await api.post(`/api/location/consents/${id}/revoke`,{});setNotice("Permission revoked. Connected clients enforce the stop immediately; disconnected clients are rejected by the server and must apply the stop on reconnect.");await load();}catch(e:any){setError(e.message||"Unable to revoke permission.");}finally{setBusy(false);}}
 if(loading||!user)return <main style={{padding:"2rem"}}>Loading…</main>;
 return <main style={{maxWidth:900,margin:"0 auto",padding:"2rem 1rem",color:"var(--text)"}}>
  <PersonalAccountNav />
  <h1>Location permissions</h1><p>SIMTRACE collects device location only for a defined purpose, device, recipient, scope and duration. Device ownership does not grant blanket access to another person’s location.</p>
  {error&&<p role="alert" style={{color:"var(--danger,#b91c1c)"}}>{error}</p>}{notice&&<p role="status">{notice}</p>}
  <section style={panel}><h2>Grant location sharing</h2><form onSubmit={grant} style={{display:"grid",gap:12}}>
   <label>Verified device<select style={field} value={deviceId} onChange={e=>setDeviceId(e.target.value)} required><option value="">Select device</option>{devices.map(d=><option key={d.id||d._id} value={d.id||d._id}>{[d.deviceName,d.make,d.model].filter(Boolean).join(" ")||String(d.id||d._id)}</option>)}</select></label>
   <label>Recipient account ID<input style={field} value={recipientId} onChange={e=>setRecipientId(e.target.value)} placeholder="Recipient's account ID" required/></label>
   <label>Purpose<select style={field} value={purpose} onChange={e=>setPurpose(e.target.value)}><option value="personal_safety">Personal safety</option><option value="family_safety">Family safety</option><option value="lost_device_recovery">Lost-device recovery</option><option value="other">Other</option></select></label>
   <fieldset style={{border:"1px solid var(--border)",borderRadius:8,padding:12}}><legend>Permission scopes</legend>{scopes.map(scope=><label key={scope} style={{display:"block",padding:4}}><input type="checkbox" checked={selected.includes(scope)} onChange={e=>setSelected(old=>e.target.checked?[...old,scope]:old.filter(x=>x!==scope))}/> {scope.replaceAll("_"," ")}</label>)}</fieldset>
   <label>Expires at<input type="datetime-local" style={field} value={expiresAt} onChange={e=>setExpiresAt(e.target.value)} required/></label>
   <p>Background collection requires a separate operating-system permission prompt on the device. Granting it here does not bypass that prompt.</p>
   <button disabled={busy||!deviceId||!recipientId||selected.length===0} type="submit">{busy?"Saving…":"Grant permission"}</button>
  </form></section>
  <section style={panel}><h2>Existing permissions</h2>{consents.length===0?<p>No location-sharing permissions recorded.</p>:consents.map(c=><article key={c.id||c._id} style={{borderTop:"1px solid var(--border)",padding:"1rem 0"}}><strong>{c.purpose.replaceAll("_"," ")}</strong><p>Device: {c.deviceId} · Recipient: {c.recipientId}</p><p>Scopes: {c.scopes.join(", ")} · Status: {c.status} · Expires: {new Date(c.expiresAt).toLocaleString()}</p>{c.status==="GRANTED"&&<button disabled={busy} onClick={()=>revoke(String(c.id||c._id))}>Revoke permission</button>}</article>)}</section>
 </main>;
}
