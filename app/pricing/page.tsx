"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../lib/auth";
import { api } from "../../lib/api";

type Plan={id:string;code:string;name:string;description?:string;price_minor:string|number|null;currency:string;billing_interval:string;interval_count:number;trial_days:number;limits:Record<string,unknown>;features:Record<string,unknown>|string[];target_customer_types:string[]};
const unwrap=<T,>(r:any):T=>(r?.data??r) as T;
const price=(p:Plan)=>p.price_minor==null?"Custom pricing":`${p.currency} ${(Number(p.price_minor)/100).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const featureList=(f:Plan["features"]):string[]=>Array.isArray(f)?f:Object.entries(f||{}).filter(([,v])=>v===true||typeof v==="string"||typeof v==="number").map(([k,v])=>`${k.replaceAll("_"," ")}: ${String(v)}`);

export default function PricingPage(){
  const {user}=useAuth(); const router=useRouter();
  const [plans,setPlans]=useState<Plan[]>([]); const [current,setCurrent]=useState<any>(null); const [organizations,setOrganizations]=useState<any[]>([]); const [selectedOrganizationId,setSelectedOrganizationId]=useState("");
  const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(""); const [message,setMessage]=useState(""); const [error,setError]=useState("");
  useEffect(()=>{let alive=true; Promise.all([api.get("/api/commercial/catalog"),user?api.commercialAccess().catch(()=>null):Promise.resolve(null)]).then(([p,a])=>{if(!alive)return;setPlans(unwrap<Plan[]>(p)||[]);const access=a?unwrap<any>(a):null;const orgs=access?.organizations||[];setOrganizations(orgs);if(orgs.length===1)setSelectedOrganizationId(orgs[0].organization_id);else if(orgs.length>1)setSelectedOrganizationId((current:string)=>current||orgs[0].organization_id);}).catch((e:any)=>setError(e?.message||"Pricing catalogue is unavailable")).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[user]);
  useEffect(()=>{if(!user||!selectedOrganizationId)return;let alive=true;api.get("/api/commercial/organization/subscription",{"X-SimTrace-Organization-Id":selectedOrganizationId}).then((r:any)=>{if(alive)setCurrent(unwrap<any>(r));}).catch(()=>{});return()=>{alive=false;};},[user,selectedOrganizationId]);
  async function selectPlan(plan:Plan){
    if(!user){router.push("/register");return;}
    if(plan.price_minor==null){setMessage(`${plan.name} requires a reviewed custom contract and quotation. No invoice or payment has been created.`);return;}
    if(!plan.id)return;
    setBusy(plan.id);setError("");setMessage("");
    try{
      const headers=selectedOrganizationId?{"X-SimTrace-Organization-Id":selectedOrganizationId}:undefined;
      const result=unwrap<any>(await api.post("/api/commercial/organization/subscription/select",{planId:plan.id,idempotencyKey:crypto.randomUUID()},headers));
      if(result.subscriptionActivated){setCurrent({...result.subscription,plan_code:plan.code,plan_name:plan.name});setMessage(`${plan.name} is active. Commercial entitlement is still subject to role, consent, legal-authority and resource-level controls.`);}
      else setMessage(`Invoice ${result.invoice?.invoice_number||"issued"} created for ${plan.name}. The subscription has NOT been activated. Payment providers are not yet configured; no payment was collected.`);
    }catch(e:any){setError(e?.message||"Plan selection could not be completed");}
    finally{setBusy("");}
  }
  return <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
    {user&&organizations.length>1&&<div className="mx-auto mb-5 max-w-md"><label className="mb-1 block text-xs font-semibold text-slate-600">Billing account</label><select value={selectedOrganizationId} onChange={e=>setSelectedOrganizationId(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm">{organizations.map(o=><option key={o.organization_id} value={o.organization_id}>{o.organization_name} · {o.role}</option>)}</select></div>}
    <header className="mx-auto mb-8 max-w-2xl text-center"><p className="text-xs font-bold uppercase tracking-[.18em] text-sky-700">SIMTRACE plans</p><h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">Simple, transparent service plans</h1><p className="mt-3 text-sm text-slate-600">Plans and prices are loaded from the active SIMTRACE commercial catalogue. Feature availability never overrides account permissions, consent or legal authority.</p></header>
    {message&&<div role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{message}</div>}
    {error&&<div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}
    {loading?<p className="py-10 text-center text-sm text-slate-500">Loading current plan catalogue…</p>:plans.length===0?<div className="rounded-2xl border border-slate-200 bg-white p-8 text-center"><h2 className="font-bold">No published plans yet</h2><p className="mt-2 text-sm text-slate-500">The commercial team has not activated any customer-facing plans. Please check again later.</p></div>:<div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{plans.map(p=>{const isCurrent=current?.plan_code===p.code&&["active","trialing"].includes(current?.status);return <article key={p.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><div className="text-xs font-bold uppercase tracking-wider text-sky-700">{p.code}</div><h2 className="mt-2 text-xl font-black">{p.name}</h2><p className="mt-2 min-h-10 text-sm text-slate-500">{p.description||"SIMTRACE service package"}</p><div className="mt-5 text-3xl font-black">{price(p)}</div><div className="mt-1 text-xs text-slate-500">{p.billing_interval||"custom interval"}{p.interval_count>1?` · every ${p.interval_count}`:""}{p.trial_days?` · ${p.trial_days}-day trial where eligible`:""}</div><ul className="my-6 flex-1 space-y-2 text-sm text-slate-700">{featureList(p.features).map((f,i)=><li key={`${p.code}-${i}`} className="flex gap-2"><span className="text-emerald-600">✓</span><span>{f}</span></li>)}{Object.entries(p.limits||{}).map(([k,v])=><li key={k} className="text-xs text-slate-500">{k.replaceAll("_"," ")}: {String(v)}</li>)}</ul><button disabled={!!busy||isCurrent} onClick={()=>void selectPlan(p)} className="rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-slate-300">{busy===p.id?"Processing…":isCurrent?"Current plan":p.price_minor==null?"Request a quote":Number(p.price_minor)===0?"Activate free plan":"Select plan / issue invoice"}</button><p className="mt-3 text-[11px] leading-5 text-slate-500">Paid plans remain inactive until payment is verified by an approved provider and subscription activation is recorded.</p></article>;})}</div>}
    <section className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-5"><h2 className="font-bold">Payment and tax readiness</h2><p className="mt-2 text-sm text-slate-600">Live M-Pesa, card and bank payments are not enabled in this release. Do not send money to unofficial payment numbers. Tax classification and electronic invoicing requirements must be confirmed by qualified finance and tax reviewers before production activation.</p></section>
  </main>;
}
