"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";

type Envelope<T> = { success?: boolean; data?: T; message?: string };
type Overview = { generatedAt: string; source: string; users: { total: number; active: number }; organizations: { total: number; active: number }; subscriptions: { total: number; active: number; trialing: number; past_due: number }; invoices: { total: number; outstanding: number; paid_minor: string; outstanding_minor: string }; payments: { total: number; succeeded: number; failed: number }; reconciliation: { open: number }; recurringRevenue: { status: string }; livePaymentProviders: Record<string,string> };
type Plan = { id: string; code: string; name: string; price_minor: string | number; currency: string; billing_interval: string; active: boolean; target_customer_types?: string[] };
const value = <T,>(r: Envelope<T> | T): T => ((r as Envelope<T>)?.data ?? r) as T;
const money = (minor: string | number | undefined, currency = "KES") => minor == null ? "Unavailable" : `${currency} ${(Number(minor)/100).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;

export default function CommercialOperationsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [overview,setOverview] = useState<Overview|null>(null);
  const [access,setAccess] = useState<any>(null);
  const [accessLoading,setAccessLoading] = useState(true);
  const [selectedOrganizationId,setSelectedOrganizationId] = useState("");
  const [plans,setPlans] = useState<Plan[]>([]);
  const [customers,setCustomers] = useState<any[]>([]);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [showCreate,setShowCreate] = useState(false);
  const [draft,setDraft] = useState({code:"",name:"",priceMinor:"",currency:"KES",billingInterval:"monthly",targetCustomerTypes:"personal,family"});
  const isSuper = access?.isSuperAdmin === true;
  const allowed = access?.canAccessCommercialAdmin === true;

  const load = useCallback(async () => {
    setError("");
    try {
      if (isSuper) {
        const [o,p,c] = await Promise.all([api.get("/api/commercial/admin/overview"),api.get("/api/commercial/admin/plans"),api.get("/api/commercial/admin/customers?limit=100")]);
        setOverview(value<Overview>(o)); setPlans(value<Plan[]>(p)||[]); setCustomers(value<any[]>(c)||[]);
      } else {
        const headers=selectedOrganizationId?{"X-SimTrace-Organization-Id":selectedOrganizationId}:undefined;
        const [p,s,i] = await Promise.all([api.get("/api/commercial/organization/plans",headers),api.get("/api/commercial/organization/subscription",headers),api.get("/api/commercial/organization/invoices",headers)]);
        setPlans(value<Plan[]>(p)||[]);
        const sub=value<any>(s); setOverview({source:"organization_scoped",generatedAt:new Date().toISOString(),users:{total:0,active:0},organizations:{total:1,active:1},subscriptions:{total:sub?.status==="active"?1:0,active:sub?.status==="active"?1:0,trialing:sub?.status==="trialing"?1:0,past_due:sub?.status==="past_due"?1:0},invoices:{total:(value<any[]>(i)||[]).length,outstanding:0,paid_minor:"0",outstanding_minor:"0"},payments:{total:0,succeeded:0,failed:0},reconciliation:{open:0},recurringRevenue:{status:"Organization-scoped summary; global finance metrics restricted"},livePaymentProviders:{mpesa:"not_configured",stripe:"not_configured",bank:"not_configured"}});
      }
    } catch(e:any) { setError(e?.message||"Commercial data could not be loaded. Confirm the database migration and access permissions."); }
  },[isSuper,selectedOrganizationId]);

  useEffect(()=>{
    if(loading)return;
    if(!user){router.replace("/login");setAccessLoading(false);return;}
    let active=true;
    api.commercialAccess().then((r:any)=>{
      if(!active)return;
      const a=r?.data??r;setAccess(a);
      if(a?.organizations?.length===1)setSelectedOrganizationId(a.organizations[0].organization_id);
      else if(a?.organizations?.length>1)setSelectedOrganizationId((current:string)=>current||a.organizations[0].organization_id);
    }).catch((e:any)=>{if(active)setError(e?.message||"Could not verify commercial administration access");}).finally(()=>{if(active)setAccessLoading(false);});
    return()=>{active=false;};
  },[user,loading,router]);
  useEffect(()=>{if(!accessLoading&&allowed)void load();},[accessLoading,allowed,load]);

  async function createPlan(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      await api.post("/api/commercial/admin/plans",{code:draft.code,name:draft.name,priceMinor:Number(draft.priceMinor),currency:draft.currency,billingInterval:draft.billingInterval,targetCustomerTypes:draft.targetCustomerTypes.split(",").map(x=>x.trim()).filter(Boolean)});
      setShowCreate(false); setDraft({code:"",name:"",priceMinor:"",currency:"KES",billingInterval:"monthly",targetCustomerTypes:"personal,family"}); await load();
    } catch(e:any){setError(e?.message||"Plan could not be created");} finally{setBusy(false);}
  }

  if(loading || accessLoading || !user) return <div className="p-8 text-sm text-slate-500">Verifying commercial access…</div>;
  if(!allowed) return <div className="p-8 text-sm text-slate-600">{error||"Your persisted account does not have commercial administration permissions."}</div>;
  return <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8 text-slate-900">
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
        <div><Link href="/admin" className="text-xs font-semibold text-blue-700">← Administration</Link><h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Commercial operations</h1><p className="mt-1 text-sm text-slate-500">Governed subscriptions, invoices, payment attempts and financial oversight.</p></div>
        <div className="flex flex-wrap gap-2">{!isSuper&&(access?.organizations?.length||0)>1&&<select aria-label="Organization" value={selectedOrganizationId} onChange={e=>setSelectedOrganizationId(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm">{access.organizations.map((o:any)=><option key={o.organization_id} value={o.organization_id}>{o.organization_name} · {o.role}</option>)}</select>}<button onClick={()=>void load()} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold">Refresh</button>{isSuper&&<button onClick={()=>setShowCreate(v=>!v)} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Create plan</button>}</div>
      </header>
      {error&&<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}
      {showCreate&&<form onSubmit={createPlan} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-3"><h2 className="font-bold sm:col-span-2 lg:col-span-3">Create inactive plan</h2><input required placeholder="Plan code (e.g. family_plus)" value={draft.code} onChange={e=>setDraft({...draft,code:e.target.value})} className="rounded-lg border p-3 text-sm"/><input required placeholder="Plan name" value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} className="rounded-lg border p-3 text-sm"/><input required type="number" min="0" placeholder="Price in minor units (KES cents)" value={draft.priceMinor} onChange={e=>setDraft({...draft,priceMinor:e.target.value})} className="rounded-lg border p-3 text-sm"/><select value={draft.currency} onChange={e=>setDraft({...draft,currency:e.target.value})} className="rounded-lg border p-3 text-sm"><option>KES</option><option>USD</option></select><select value={draft.billingInterval} onChange={e=>setDraft({...draft,billingInterval:e.target.value})} className="rounded-lg border p-3 text-sm"><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="one_time">One time</option></select><input placeholder="Customer types, comma separated" value={draft.targetCustomerTypes} onChange={e=>setDraft({...draft,targetCustomerTypes:e.target.value})} className="rounded-lg border p-3 text-sm"/><p className="text-xs text-slate-500 sm:col-span-2 lg:col-span-3">Plans are created inactive. Activation and customer-facing price changes require a separate governed release.</p><div className="flex gap-2 sm:col-span-2 lg:col-span-3"><button disabled={busy} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">{busy?"Saving…":"Save inactive plan"}</button><button type="button" onClick={()=>setShowCreate(false)} className="rounded-lg border px-4 py-2 text-sm">Cancel</button></div></form>}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[{label:"Organizations",v:overview?.organizations?.total,sub:"Canonical organization records"},{label:"Active subscriptions",v:overview?.subscriptions?.active,sub:`${overview?.subscriptions?.trialing??"—"} trials · ${overview?.subscriptions?.past_due??"—"} past due`},{label:"Invoices",v:overview?.invoices?.total,sub:`${overview?.invoices?.outstanding??"—"} outstanding`},{label:"Open reconciliation exceptions",v:overview?.reconciliation?.open,sub:"Requires finance investigation"}].map(x=><article key={x.label} className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{x.label}</p><p className="mt-2 text-3xl font-black tabular-nums">{x.v??"—"}</p><p className="mt-1 text-xs text-slate-500">{x.sub}</p></article>)}
      </section>
      <section className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Financial ledger</h2><div className="mt-4 grid grid-cols-2 gap-4"><div><p className="text-xs text-slate-500">Paid invoices</p><p className="mt-1 text-xl font-bold">{money(overview?.invoices?.paid_minor)}</p></div><div><p className="text-xs text-slate-500">Outstanding balance</p><p className="mt-1 text-xl font-bold">{money(overview?.invoices?.outstanding_minor)}</p></div><div><p className="text-xs text-slate-500">Successful payment attempts</p><p className="mt-1 text-xl font-bold">{overview?.payments?.succeeded??"—"}</p></div><div><p className="text-xs text-slate-500">Failed payment attempts</p><p className="mt-1 text-xl font-bold">{overview?.payments?.failed??"—"}</p></div></div><p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Recurring revenue is not calculated until recurring price schedules and recognition rules are verified. Do not interpret paid invoices as recognised revenue.</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Payment provider readiness</h2><div className="mt-4 space-y-3">{(Object.entries(overview?.livePaymentProviders||{mpesa:"not_configured",stripe:"not_configured",bank:"not_configured"}) as Array<[string,string]>).map(([name,status])=><div key={name} className="flex items-center justify-between border-b border-slate-100 pb-2 text-sm"><span className="capitalize">{name}</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{status.replaceAll("_"," ")}</span></div>)}</div><p className="mt-4 text-xs text-slate-500">No live charge is initiated by this release. Sandbox attempts remain pending and cannot grant paid entitlements.</p></article>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5"><div className="mb-4 flex items-center justify-between"><h2 className="font-bold">Subscription plan catalogue</h2><span className="text-xs text-slate-500">{plans.length} records</span></div>{plans.length===0?<p className="text-sm text-slate-500">No active plans are available from the canonical database.</p>:<div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="p-3">Plan</th><th className="p-3">Code</th><th className="p-3">Price</th><th className="p-3">Interval</th><th className="p-3">Status</th></tr></thead><tbody>{plans.map(p=><tr key={p.id} className="border-b last:border-0"><td className="p-3 font-semibold">{p.name}</td><td className="p-3 font-mono text-xs">{p.code}</td><td className="p-3">{money(p.price_minor,p.currency)}</td><td className="p-3">{p.billing_interval||"—"}</td><td className="p-3">{p.active?<span className="text-emerald-700">Active</span>:<span className="text-slate-500">Inactive</span>}</td></tr>)}</tbody></table></div>}</section>
      {isSuper&&<section className="rounded-2xl border border-slate-200 bg-white p-5"><div className="mb-4 flex items-center justify-between"><h2 className="font-bold">Customer organizations</h2><span className="text-xs text-slate-500">{customers.length} records loaded</span></div>{customers.length===0?<p className="text-sm text-slate-500">No organization records found.</p>:<div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="p-3">Organization</th><th className="p-3">Type</th><th className="p-3">Members</th><th className="p-3">Subscription</th><th className="p-3">Plan</th><th className="p-3">Status</th></tr></thead><tbody>{customers.map(c=><tr key={c.organization_id} className="border-b last:border-0"><td className="p-3 font-semibold">{c.organization_name}</td><td className="p-3">{c.type}</td><td className="p-3">{c.member_count}</td><td className="p-3">{c.subscription_status||"none"}</td><td className="p-3">{c.plan_code||"—"}</td><td className="p-3">{c.status}</td></tr>)}</tbody></table></div>}</section>}
      <footer className="text-xs text-slate-500">Data source: {overview?.source||"canonical database"} · {overview?.generatedAt?`Refreshed ${new Date(overview.generatedAt).toLocaleString()}`:"Waiting for data"}</footer>
    </div>
  </main>;
}
