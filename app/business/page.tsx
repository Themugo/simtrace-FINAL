"use client";

import React, { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useAuth } from "../../lib/auth";
import { api } from "../../lib/api";
import {
  Activity, AlertTriangle, ArrowLeft, ArrowRight, Bell, Building2, CheckCircle2,
  ChevronDown, ChevronRight, ClipboardCheck, CreditCard, FileBarChart2, FileText,
  HelpCircle, LayoutDashboard, LogOut, MapPin, Menu, Search, Settings, ShieldCheck,
  Smartphone, Store, Users, X, BriefcaseBusiness, LockKeyhole, RefreshCw
} from "lucide-react";

type Partner = {
  _id: string; legalName: string; category: string; country: string;
  verificationStatus: string; status: string; officialEmail?: string;
  registrationNumber?: string; website?: string; createdAt?: string;
  agreementStatus?: string; integrationStatus?: string;
};
type StaffMember = {
  _id: string; userId: string; email?: string; role: string; status: string;
  permissions?: string[]; branchIds?: string[]; joinedAt?: string;
};
type DashboardData = {
  partners: Partner[]; agreements: any[]; requests: any[]; grants: any[];
  providers: any[]; counts?: { partners: number; verified: number; activeAgreements: number; pendingRequests: number };
};

const groups = [
  { label: "WORKSPACE", items: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "activity", label: "Recent Activity", icon: Activity },
  ]},
  { label: "DEVICE OPERATIONS", items: [
    { id: "inspections", label: "Device Inspections", icon: ClipboardCheck },
    { id: "verification", label: "Device Verification", icon: Smartphone },
    { id: "reports", label: "Inspection Reports", icon: FileBarChart2 },
  ]},
  { label: "CUSTOMER OPERATIONS", items: [
    { id: "customers", label: "Customers", icon: Store },
    { id: "transactions", label: "Transactions", icon: CreditCard },
  ]},
  { label: "ORGANIZATION", items: [
    { id: "staff", label: "Staff & Permissions", icon: Users },
    { id: "branches", label: "Branches & Locations", icon: MapPin },
    { id: "profile", label: "Business Profile", icon: Building2 },
  ]},
  { label: "STOCK & INVENTORY", items: [
    { id: "inventory", label: "Inventory & Stock", icon: Store },
    { id: "procurement", label: "Suppliers & Procurement", icon: BriefcaseBusiness },
  ]},
  { label: "RISK & COMPLIANCE", items: [
    { id: "alerts", label: "Alerts & Cases", icon: AlertTriangle },
    { id: "audit", label: "Security & Audit", icon: ShieldCheck },
  ]},
  { label: "ACCOUNT MANAGEMENT", items: [
    { id: "subscription", label: "Subscription & Usage", icon: CreditCard },
    { id: "settings", label: "Business Settings", icon: Settings },
    { id: "help", label: "Help & Support", icon: HelpCircle },
  ]},
];

const featureDescriptions: Record<string, { title: string; description: string; state: string }> = {
  procurement: { title: "Suppliers & procurement", description: "Organization-scoped suppliers, purchase orders, goods receiving and inter-branch stock transfers use the existing inventory movement ledger.", state: "Procurement APIs connected; staging transaction certification required" },
  activity: { title: "Recent business activity", description: "Recent inspection and case records are available from the organization-scoped business service. Institutional events remain in the institutional audit workspace.", state: "Business inspection activity available" },
  inspections: { title: "Device inspections", description: "Create, verify, complete and review organization-scoped inspections using the business inspection service.", state: "Connected to persisted business inspections" },
  verification: { title: "Business device verification", description: "Checks SIMTRACE internal device and lost-device records only. An internal no-match is not external registry clearance.", state: "Internal SIMTRACE verification only" },
  reports: { title: "Inspection reports", description: "Persisted inspection reports are generated as private server-side PDFs and downloaded through authenticated organization-scoped routes.", state: "Private report service connected" },
  customers: { title: "Customers", description: "Create and search organization-scoped customer records. Collect only necessary contact information and avoid storing identity data without a business purpose.", state: "Persisted organization-scoped records" },
  branches: { title: "Branches & locations", description: "Branch records and branch-scoped inspection, report and case access are available. Assign staff to explicit branch scopes before restricting their access.", state: "Branch model and APIs available; management UI in progress" },
  alerts: { title: "Business alerts & cases", description: "This workspace can show institutional requests and agreements. A dedicated business device-risk case queue is not yet mounted.", state: "Partially available — institutional requests only" },
  audit: { title: "Business security & audit", description: "The existing institutional audit endpoint is available to authorized members. Access is scoped to the current organization's membership.", state: "Available — institutional audit records" },
  subscription: { title: "Subscription & usage", description: "Inspection operational caps and commercial entitlements are separate. Commercial access fails closed until a Super Admin-approved organization mapping exists.", state: "Governed mapping; fail-closed entitlement resolution" },
  settings: { title: "Business settings", description: "Organization details and institutional access settings are managed through the existing institutional services.", state: "Available — organization profile and access settings" },
  help: { title: "Help & support", description: "Use the existing SIMTRACE support and documentation channels. Business-specific ticket management is not represented as active until its API is verified.", state: "General support available" },
};

function statusTone(value?: string) {
  const v = String(value || "").toLowerCase();
  if (["verified", "active", "approved", "completed"].includes(v)) return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (["rejected", "suspended", "terminated", "failed"].includes(v)) return "bg-rose-50 text-rose-700 ring-rose-200";
  return "bg-amber-50 text-amber-800 ring-amber-200";
}

export default function BusinessWorkstationPage() {
  const { user, loading: authLoading, logout } = useAuth();
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [active, setActive] = useState(() => { const part = typeof window !== "undefined" ? window.location.pathname.split("/")[2] : "overview"; return groups.flatMap(g => g.items).some(i => i.id === part) ? part : "overview"; });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const [form, setForm] = useState({ legalName: "", category: "corporate", registrationNumber: "", officialEmail: "", website: "", country: "KE", jurisdiction: "KE" });
  const [staffFormOpen, setStaffFormOpen] = useState(false);
  const [staffForm, setStaffForm] = useState({ userId: "", email: "", role: "request_officer", branchIds: [] as string[], permissions: ["business.inspection.read","business.customer.read","business.transaction.read"] as string[] });
  const [businessMetrics, setBusinessMetrics] = useState<any>(null);
  const [inspections, setInspections] = useState<any[]>([]);
  const [businessReports, setBusinessReports] = useState<any[]>([]);
  const [businessCases, setBusinessCases] = useState<any[]>([]);
  const [inspectionForm, setInspectionForm] = useState({ imei: "", deviceType: "phone", brand: "", model: "", purpose: "Pre-purchase device inspection", customerReference: "", transactionReference: "" });
  const [selectedInspection, setSelectedInspection] = useState<any>(null);
  const [inspectionBusy, setInspectionBusy] = useState(false);
  const [inspectionCreationKey, setInspectionCreationKey] = useState(() => crypto.randomUUID());
  const [reportPreview, setReportPreview] = useState<any>(null);
  const [deviceHistory,setDeviceHistory]=useState<any>(null);
  const videoRef=useRef<HTMLVideoElement|null>(null);
  const cameraStreamRef=useRef<MediaStream|null>(null);
  const [cameraMessage,setCameraMessage]=useState("");
  const [ocrCandidate,setOcrCandidate]=useState("");
  const [ocrMessage,setOcrMessage]=useState("");
  const [customers,setCustomers]=useState<any[]>([]);
  const [transactions,setTransactions]=useState<any[]>([]);
  const [inventoryItems,setInventoryItems]=useState<any[]>([]);
  const [branches,setBranches]=useState<any[]>([]);
  const [suppliers,setSuppliers]=useState<any[]>([]);
  const [purchaseOrders,setPurchaseOrders]=useState<any[]>([]);
  const [stockTransfers,setStockTransfers]=useState<any[]>([]);
  const [supplierForm,setSupplierForm]=useState({name:"",email:"",phone:"",address:"",categories:"parts"});
  const [poForm,setPoForm]=useState({branchId:"",supplierId:"",itemId:"",quantity:"1",unitCost:"0",currency:"KES"});
  const [transferForm,setTransferForm]=useState({sourceBranchId:"",destinationBranchId:"",itemId:"",quantity:"1",idempotencyKey:crypto.randomUUID()});
  const [branchForm,setBranchForm]=useState({name:"",code:"",address:"",contactEmail:""});
  const [customerForm,setCustomerForm]=useState({name:"",phone:"",email:"",branchId:"",communicationConsent:false});
  const [transactionForm,setTransactionForm]=useState({customerId:"",branchId:"",type:"repair_service",description:"",amount:"",currency:"KES"});
  const [inventoryForm,setInventoryForm]=useState({branchId:"",sku:"",name:"",category:"parts",unit:"unit",reorderLevel:"0"});
  const [stockForm,setStockForm]=useState({itemId:"",type:"received",quantity:"1",direction:"in",reason:"Goods received",idempotencyKey:crypto.randomUUID()});

  const businessHeaders = useMemo(() => selectedId ? { "X-SimTrace-Organization-Id": selectedId } : {}, [selectedId]);


  const selected = useMemo(() => dashboard?.partners?.find(p => p._id === selectedId) || dashboard?.partners?.[0] || null, [dashboard, selectedId]);

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await api.get("/api/institutional/dashboard") as DashboardData;
      setDashboard(data);
      const first = data.partners?.find(p => p._id === selectedId) || data.partners?.[0];
      if (first) {
        setSelectedId(first._id);
        try {
          const staffData = await api.get(`/api/institutional/partners/${first._id}/staff`);
          setStaff(staffData.staff || []);
        } catch { setStaff([]); }
      } else {
        setStaff([]);
      }
    } catch (e: any) {
      setError(e?.message || "Unable to load your business workspace.");
      setDashboard(null);
    } finally { setLoading(false); }
  }, [selectedId]);

  useEffect(() => {
    if (!authLoading && !user) window.location.assign("/login?next=%2Fbusiness");
  }, [authLoading, user]);

  useEffect(() => { if (user) void refresh(); }, [user, refresh]);

  useEffect(() => {
    if (!selectedId || !dashboard?.partners?.some(p => p._id === selectedId)) return;
    let alive = true;
    Promise.all([
      api.get("/api/business/dashboard", businessHeaders),
      api.get("/api/business/inspections", businessHeaders),
      api.get("/api/business/reports", businessHeaders),
      api.get("/api/business/cases", businessHeaders).catch(() => ({ cases: [] })),
    ]).then(([metrics, history, reports, cases]) => {
      if (!alive) return;
      setBusinessMetrics(metrics);
      setInspections(history.items || []);
      setBusinessReports(reports.reports || []);
      setBusinessCases(cases.cases || []);
    }).catch(() => { if (alive) { setBusinessMetrics(null); setInspections([]); setBusinessReports([]); setBusinessCases([]); } });

    api.get(`/api/institutional/partners/${selectedId}/staff`)
      .then(data => { if (alive) setStaff(data.staff || []); })
      .catch(() => { if (alive) setStaff([]); });
    return () => { alive = false; };
  }, [selectedId, dashboard?.partners, businessHeaders]);

  const go = (id: string) => { setActive(id); setSidebarOpen(false); window.history.pushState({ businessSection: id }, "", `/business/${id === "overview" ? "" : id}`); window.dispatchEvent(new Event("simtrace:navigate")); };
  const logoutNow = () => { logout(); window.location.assign("/login"); };
  const createBusiness = async (e: React.FormEvent) => {
    e.preventDefault(); setFormBusy(true); setError(""); setNotice("");
    try {
      await api.post("/api/institutional/partners", form);
      setNotice("Business workspace application submitted. Verification is pending; privileged access remains restricted until approval.");
      setFormOpen(false); setForm({ legalName: "", category: "corporate", registrationNumber: "", officialEmail: "", website: "", country: "KE", jurisdiction: "KE" });
      await refresh();
    } catch (e: any) { setError(e?.message || "Unable to submit business registration."); }
    finally { setFormBusy(false); }
  };
  const inviteStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setFormBusy(true); setError(""); setNotice("");
    try {
      await api.post(`/api/institutional/partners/${selected._id}/staff`, {
        userId: staffForm.userId.trim(), email: staffForm.email.trim() || undefined,
        role: staffForm.role, branchIds: staffForm.branchIds, permissions: staffForm.permissions
      });
      setNotice("Invitation created. The invited person must sign in and accept it before gaining access.");
      setStaffFormOpen(false); setStaffForm({ userId: "", email: "", role: "request_officer", branchIds: [], permissions: ["business.inspection.read","business.customer.read","business.transaction.read"] });
      const data = await api.get(`/api/institutional/partners/${selected._id}/staff`); setStaff(data.staff || []);
    } catch (e: any) { setError(e?.message || "Unable to invite staff. The current API requires an existing SIMTRACE user ID."); }
    finally { setFormBusy(false); }
  };

  const updateStaffStatus = async (member: StaffMember, status: "active"|"suspended"|"removed") => {
    if (!selected) return;
    try { await api.patch(`/api/institutional/partners/${selected._id}/staff/${member._id}`,{status}); setNotice(`Staff membership ${status}.`); const data=await api.get(`/api/institutional/partners/${selected._id}/staff`);setStaff(data.staff||[]); }
    catch(e:any){setError(e?.message||"Staff access update failed.");}
  };
  const loadBusinessData = async () => {
    if (!selectedId) return;
    const [metrics, history, reports, cases] = await Promise.all([
      api.get("/api/business/dashboard", businessHeaders),
      api.get("/api/business/inspections", businessHeaders),
      api.get("/api/business/reports", businessHeaders),
      api.get("/api/business/cases", businessHeaders).catch(() => ({ cases: [] })),
    ]);
    setBusinessMetrics(metrics); setInspections(history.items || []); setBusinessReports(reports.reports || []); setBusinessCases(cases.cases || []);
  };
  const startIdentifierCamera=async()=>{try{
    if(!navigator.mediaDevices?.getUserMedia){setCameraMessage("Camera capture is not supported in this browser. Enter the identifier manually.");return;}
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
    cameraStreamRef.current=stream;if(videoRef.current){videoRef.current.srcObject=stream;await videoRef.current.play();}
    setCameraMessage("Camera ready. Align a QR code or supported barcode, then press Scan code.");
  }catch(e:any){setCameraMessage(e?.name==="NotAllowedError"?"Camera permission was denied. You can still enter the identifier manually.":"Camera unavailable. Use manual identifier entry.");}};
  const scanIdentifierCode=async()=>{try{
    const Detector=(window as any).BarcodeDetector;
    if(!Detector){setCameraMessage("Barcode/QR scanning is not supported by this browser. Use manual entry.");return;}
    if(!videoRef.current){setCameraMessage("Start the camera first.");return;}
    const detector=new Detector({formats:["qr_code","code_128","code_39","ean_13","ean_8","upc_a","upc_e","itf","data_matrix"]});
    const codes=await detector.detect(videoRef.current);
    const raw=String(codes?.[0]?.rawValue||"").trim();
    if(!raw){setCameraMessage("No code detected. Adjust focus and try again, or enter manually.");return;}
    setInspectionForm(v=>({...v,imei:raw.replace(/[^0-9]/g,"")}));
    setCameraMessage("Code captured. Review and confirm the identifier before submitting the inspection.");
  }catch{setCameraMessage("Scan failed. Try again or enter the identifier manually.");}};
  const stopIdentifierCamera=()=>{cameraStreamRef.current?.getTracks().forEach(t=>t.stop());cameraStreamRef.current=null;if(videoRef.current)videoRef.current.srcObject=null;setCameraMessage("Camera stopped.");};
  const runBusinessOcr=async(file?:File)=>{if(!file)return;setOcrCandidate("");setOcrMessage("Reading image locally in this browser…");try{
    const Detector=(window as any).TextDetector;
    if(!Detector||typeof createImageBitmap!=="function"){setOcrMessage("This browser does not provide native text detection. Use manual entry or QR/barcode capture.");return;}
    if(file.size>8*1024*1024||!file.type.startsWith("image/")){setOcrMessage("Choose an image under 8 MB.");return;}
    const bitmap=await createImageBitmap(file);const blocks=await new Detector().detect(bitmap);bitmap.close?.();
    const text=(blocks||[]).map((b:any)=>b.rawValue||"").join(" ");
    const matches=text.match(/(?:\d[\s-]*){14,17}/g)||[];
    const candidate=matches.map((v:string)=>v.replace(/\D/g,"")).find((v:string)=>v.length>=14&&v.length<=17);
    if(candidate){setOcrCandidate(candidate);setOcrMessage("Possible identifier found. Review it against the physical label before using it. OCR does not verify ownership or authenticity.");}
    else setOcrMessage("No identifier candidate detected. Enter it manually.");
  }catch{setOcrMessage("Image text recognition failed. Enter the identifier manually.");}};

  const createInspection = async (e: React.FormEvent) => {
    e.preventDefault(); setInspectionBusy(true); setError(""); setNotice("");
    try {
      const result = await api.post("/api/business/inspections", { ...inspectionForm, idempotencyKey: inspectionCreationKey }, businessHeaders);
      setSelectedInspection(result.inspection); setInspectionCreationKey(crypto.randomUUID()); setNotice(`Inspection ${result.inspection.inspectionRef} created. Verify the identifier to complete the check.`);
      await loadBusinessData();
    } catch (e: any) { setError(e?.message || "Unable to create inspection."); }
    finally { setInspectionBusy(false); }
  };
  const verifyInspection = async (inspection: any) => {
    setInspectionBusy(true); setError(""); setNotice("");
    try {
      const result = await api.post(`/api/business/inspections/${inspection._id}/verify`, { idempotencyKey: crypto.randomUUID() }, businessHeaders);
      setSelectedInspection(result.inspection); setNotice(`Verification result: ${result.inspection.verification?.result || "unknown"}.`);
      await loadBusinessData();
    } catch (e: any) { setError(e?.message || "Verification could not be completed."); }
    finally { setInspectionBusy(false); }
  };
  const loadDeviceHistory=async(inspection:any)=>{try{const result=await api.get(`/api/business/inspections/${inspection._id}/device-history`,businessHeaders);setDeviceHistory(result);setSelectedInspection(inspection);}catch(e:any){setError(e?.message||"Device history unavailable.");}};
  const generateBusinessReport = async (inspection: any) => {
    setInspectionBusy(true); setError("");
    try {
      const result = await api.post(`/api/business/inspections/${inspection._id}/reports`, {}, businessHeaders);
      const detail = await api.get(`/api/business/reports/${result.report._id}`, businessHeaders);
      setReportPreview(detail.report); setNotice(`Report ${result.report.reportRef} generated.`);
      await loadBusinessData();
    } catch (e: any) { setError(e?.message || "Report generation failed."); }
    finally { setInspectionBusy(false); }
  };
  const completeInspection = async (inspection: any) => {
    setInspectionBusy(true);
    try { const result = await api.post(`/api/business/inspections/${inspection._id}/complete`, {}, businessHeaders); setSelectedInspection(result.inspection); await loadBusinessData(); setNotice("Inspection completed."); }
    catch (e: any) { setError(e?.message || "Unable to complete inspection."); }
    finally { setInspectionBusy(false); }
  };

  useEffect(() => () => { cameraStreamRef.current?.getTracks().forEach(t=>t.stop()); }, []);


  const loadOperations = async () => {
    if (!selectedId) return;
    const [c,t,i,b,sup,po,tr] = await Promise.all([
      api.get("/api/business/customers",businessHeaders),
      api.get("/api/business/transactions",businessHeaders),
      api.get("/api/business/inventory/items",businessHeaders),
      api.get("/api/business/branches",businessHeaders),
      api.get("/api/business/suppliers",businessHeaders).catch(()=>({suppliers:[]})),
      api.get("/api/business/purchase-orders",businessHeaders).catch(()=>({orders:[]})),
      api.get("/api/business/stock-transfers",businessHeaders).catch(()=>({transfers:[]})),
    ]);
    setCustomers(c.items || []); setTransactions(t.items || []); setInventoryItems(i.items || []); setBranches(b.branches || []);
    setSuppliers(sup.suppliers || []); setPurchaseOrders(po.orders || []); setStockTransfers(tr.transfers || []);
  };
  const createCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post("/api/business/customers",customerForm,businessHeaders); setCustomerForm({name:"",phone:"",email:"",branchId:"",communicationConsent:false}); setNotice("Customer record created."); await loadOperations(); }
    catch (e:any) { setError(e?.message || "Customer creation failed."); }
  };
  const createTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post("/api/business/transactions",{...transactionForm,amountMinor:Math.round(Number(transactionForm.amount)*100)},businessHeaders); setNotice("Transaction recorded."); setTransactionForm({...transactionForm,description:"",amount:""}); await loadOperations(); }
    catch (e:any) { setError(e?.message || "Transaction could not be recorded."); }
  };
  const createBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post("/api/business/branches",branchForm,businessHeaders); setBranchForm({name:"",code:"",address:"",contactEmail:""}); setNotice("Branch created."); await loadOperations(); }
    catch (e:any) { setError(e?.message || "Branch creation failed."); }
  };
  const createInventoryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post("/api/business/inventory/items",{...inventoryForm,reorderLevel:Number(inventoryForm.reorderLevel)},businessHeaders); setNotice("Inventory item created."); await loadOperations(); }
    catch (e:any) { setError(e?.message || "Inventory item could not be created. Confirm branch access."); }
  };
  const recordStockMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post(`/api/business/inventory/items/${stockForm.itemId}/movements`,{...stockForm,quantity:Number(stockForm.quantity)},businessHeaders); setNotice("Stock movement recorded."); setStockForm({...stockForm,idempotencyKey:crypto.randomUUID()}); await loadOperations(); }
    catch (e:any) { setError(e?.message || "Stock movement failed. Database transaction support may be required."); }
  };
  useEffect(() => { if (["customers","transactions","inventory","branches","procurement","staff"].includes(active) && selectedId) void loadOperations().catch((e:any)=>setError(e?.message||"Unable to load operations.")); }, [active,selectedId]);

    const createSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post("/api/business/suppliers",{...supplierForm,categories:supplierForm.categories.split(",").map(x=>x.trim()).filter(Boolean)},businessHeaders); setSupplierForm({name:"",email:"",phone:"",address:"",categories:"parts"}); setNotice("Supplier record created."); await loadOperations(); }
    catch(e:any){setError(e?.message||"Supplier creation failed.");}
  };
  const createPurchaseOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post("/api/business/purchase-orders",{branchId:poForm.branchId,supplierId:poForm.supplierId,currency:poForm.currency,lines:[{itemId:poForm.itemId,quantity:Number(poForm.quantity),unitCostMinor:Math.round(Number(poForm.unitCost)*100)}]},businessHeaders); setNotice("Purchase order draft created. Submit it for maker-checker approval."); await loadOperations(); }
    catch(e:any){setError(e?.message||"Purchase order creation failed.");}
  };
  const createStockTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post("/api/business/stock-transfers",{sourceBranchId:transferForm.sourceBranchId,destinationBranchId:transferForm.destinationBranchId,idempotencyKey:transferForm.idempotencyKey,lines:[{itemId:transferForm.itemId,quantity:Number(transferForm.quantity)}]},businessHeaders); setTransferForm({...transferForm,itemId:"",quantity:"1",idempotencyKey:crypto.randomUUID()}); setNotice("Stock transfer draft created."); await loadOperations(); }
    catch(e:any){setError(e?.message||"Stock transfer creation failed.");}
  };
  useEffect(() => {
    const onPop = () => {
      const part = window.location.pathname.split("/")[2] || "overview";
      setActive(groups.flatMap(g => g.items).some(i => i.id === part) ? part : "overview");
    };
    window.addEventListener("popstate", onPop);
  return () => window.removeEventListener("popstate", onPop);
  }, []);

  if (authLoading || (!user && typeof window !== "undefined")) return <div className="min-h-screen grid place-items-center bg-slate-50 text-slate-500">Loading secure business workspace…</div>;

  const count = dashboard?.counts;
  const title = groups.flatMap(g => g.items).find(i => i.id === active)?.label || "Overview";
  const filteredStaff = staff.filter(s => `${s.email || ""} ${s.role} ${s.status}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="min-h-screen bg-[#f4f8fc] text-slate-900">
      {sidebarOpen && <button aria-label="Close menu" className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden" onClick={() => setSidebarOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[258px] flex-col bg-[#061d3b] text-white shadow-2xl transition-transform lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="border-b border-white/10 px-5 py-5">
          <a href="/business" className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl border border-cyan-300/40 bg-cyan-400/10 text-cyan-300"><ShieldCheck size={25}/></div>
            <div><div className="text-lg font-black tracking-wide">SIMTRACE<span className="text-cyan-300">™</span></div><div className="text-[9px] tracking-[.22em] text-slate-300">CONNECT · PROTECT · RECOVER</div></div>
          </a>
          <div className="mt-5 rounded-xl border border-white/10 bg-white/[.06] p-3">
            <div className="flex items-center gap-2 text-xs font-bold"><BriefcaseBusiness size={15} className="text-cyan-300"/> Business Account</div>
            <div className="mt-1 truncate text-sm text-slate-200">{selected?.legalName || "Business workspace"}</div>
            <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400"><span>{selected?.category || "Organization"}</span><ChevronDown size={13}/></div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {groups.map(group => <section key={group.label} className="mb-5">
            <div className="px-3 pb-2 text-[9px] font-extrabold tracking-[.19em] text-slate-500">{group.label}</div>
            <div className="space-y-1">{group.items.map(item => {
              const Icon = item.icon; const is = active === item.id;
              return <button key={item.id} onClick={() => go(item.id)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[12px] font-semibold transition ${is ? "bg-[#0879dc] text-white shadow-lg shadow-blue-950/30" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}>
                <Icon size={16}/><span className="flex-1">{item.label}</span>{item.id === "alerts" && (dashboard?.counts?.pendingRequests || 0) > 0 && <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[9px]">{dashboard?.counts?.pendingRequests}</span>}
              </button>;
            })}</div>
          </section>)}
        </nav>
        <div className="border-t border-white/10 p-3">
          <div className="rounded-xl bg-gradient-to-br from-blue-900 to-cyan-900/70 p-3">
            <div className="text-xs font-bold">Your business. Your control.</div>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-300">Manage approved organization access, staff and SIMTRACE activity from one workspace.</p>
          </div>
          <button onClick={logoutNow} className="mt-3 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/10"><LogOut size={16}/> Sign out</button>
        </div>
      </aside>

      <div className="min-h-screen lg:pl-[258px]">
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <button className="rounded-lg p-2 hover:bg-slate-100 lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open menu"><Menu size={20}/></button>
            <div className="hidden items-center gap-2 text-sm font-extrabold text-slate-900 sm:flex"><BriefcaseBusiness size={19} className="text-blue-700"/> Business Workstation</div>
            <span className={`hidden rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 sm:inline-flex ${statusTone(selected?.verificationStatus)}`}>{selected?.verificationStatus || "No organization"}</span>
          </div>
          <div className="flex items-center gap-2 md:gap-4">
            <div className="hidden items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 md:flex"><Search size={15} className="text-slate-500"/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search staff, workspace…" className="w-44 text-xs outline-none"/></div>
            <button onClick={() => void refresh()} title="Refresh workspace" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><RefreshCw size={17}/></button>
            <button onClick={() => go("alerts")} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"><Bell size={19}/>{(count?.pendingRequests || 0) > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500"/>}</button>
            <div className="hidden h-8 w-px bg-slate-200 sm:block"/>
            <div className="flex items-center gap-2"><div className="grid h-8 w-8 place-items-center rounded-full bg-cyan-100 text-xs font-black text-cyan-800">{(user?.name || "U").split(" ").map(x => x[0]).slice(0,2).join("")}</div><div className="hidden sm:block"><div className="text-xs font-bold">{user?.name || "Account"}</div><div className="text-[10px] text-slate-500">{selected?.legalName || user?.email || "SIMTRACE user"}</div></div><button onClick={logoutNow} className="ml-1 rounded-lg p-2 text-slate-500 hover:bg-slate-100" title="Logout"><LogOut size={16}/></button></div>
          </div>
        </header>

        <main className="mx-auto max-w-[1600px] p-4 md:p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div><div className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400">Business Account / {title}</div><h1 className="text-xl font-black tracking-tight text-[#071d3d] md:text-2xl">{title}</h1></div>
            <div className="flex items-center gap-2">
              <button onClick={() => window.history.back()} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"><ArrowLeft size={14}/> Previous</button>
              <button onClick={() => window.history.forward()} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">Next <ArrowRight size={14}/></button>
            </div>
          </div>

          {error && <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><AlertTriangle size={17} className="mt-0.5 shrink-0"/><span>{error}</span><button className="ml-auto" onClick={() => setError("")}><X size={15}/></button></div>}
          {notice && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

          {loading ? <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading live organization data…</div> : !dashboard?.partners?.length ? (
            <section className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-9">
              <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-700"><Building2 size={25}/></div>
              <h2 className="text-xl font-black">Set up your business workspace</h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">Register your organization using the existing SIMTRACE institutional onboarding service. Submission does not automatically grant verified status or integration access.</p>
              <button onClick={() => setFormOpen(v => !v)} className="mt-5 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800">Register business</button>
              {formOpen && <form onSubmit={createBusiness} className="mt-6 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">Legal business name<input required minLength={2} value={form.legalName} onChange={e => setForm({...form,legalName:e.target.value})} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"/></label>
                <label className="text-xs font-semibold">Business category<select value={form.category} onChange={e => setForm({...form,category:e.target.value})} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"><option value="corporate">Corporate</option><option value="other">Other</option></select></label>
                <label className="text-xs font-semibold">Registration number<input value={form.registrationNumber} onChange={e => setForm({...form,registrationNumber:e.target.value})} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"/></label>
                <label className="text-xs font-semibold">Official email<input type="email" value={form.officialEmail} onChange={e => setForm({...form,officialEmail:e.target.value})} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"/></label>
                <label className="text-xs font-semibold">Website<input value={form.website} onChange={e => setForm({...form,website:e.target.value})} placeholder="https://" className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"/></label>
                <label className="text-xs font-semibold">Country code<input required maxLength={2} value={form.country} onChange={e => setForm({...form,country:e.target.value.toUpperCase()})} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"/></label>
                <div className="flex gap-2 sm:col-span-2"><button disabled={formBusy} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{formBusy ? "Submitting…" : "Submit for verification"}</button><button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border px-4 py-2 text-sm">Cancel</button></div>
              </form>}
            </section>
          ) : active === "overview" ? (
            <>
              <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#06264e] via-[#064477] to-[#087e83] p-6 text-white shadow-lg md:p-8">
                <div className="relative z-10 max-w-2xl"><div className="mb-2 text-[10px] font-bold uppercase tracking-[.2em] text-cyan-200">SIMTRACE Business Account</div><h2 className="text-2xl font-black md:text-3xl">Welcome, {selected?.legalName}</h2><p className="mt-2 text-sm text-blue-100">Manage organization access, verification, staff and approved SIMTRACE operations from one secure workspace.</p><div className="mt-5 flex flex-wrap gap-2"><button onClick={() => go("profile")} className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-blue-900">Manage business profile</button><button onClick={() => go("staff")} className="rounded-lg border border-white/40 px-4 py-2 text-xs font-bold text-white">Manage staff</button></div></div>
                <div className="pointer-events-none absolute -right-8 -top-20 h-72 w-72 rounded-full border-[28px] border-cyan-300/10"/>
              </section>
              {businessMetrics?.metrics && <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[["Inspections today",businessMetrics.metrics.inspectionsToday],["This month",businessMetrics.metrics.inspectionsThisMonth],["Successful checks",businessMetrics.metrics.successfulVerifications],["Flagged devices",businessMetrics.metrics.flaggedDevices],["Open cases",businessMetrics.metrics.openCases],["Customers",businessMetrics.metrics.customers ?? 0],["Transactions",businessMetrics.metrics.transactions ?? 0],["Inventory items",businessMetrics.metrics.inventoryItems ?? 0],["Low stock",businessMetrics.metrics.lowStockItems ?? 0],["Branches",businessMetrics.metrics.branches ?? 0],["Daily checks used",`${businessMetrics.metrics.dailyUsed}/${businessMetrics.metrics.dailyLimit}`],["Remaining today",businessMetrics.metrics.dailyRemaining]].map(([label,value])=><div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-2xl font-black">{value}</div><div className="text-xs text-slate-500">{label}</div></div>)}
              </section>}
              <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  { label: "Business workspaces", value: count?.partners ?? dashboard?.partners?.length ?? 0, icon: Building2, tint: "bg-blue-50 text-blue-700" },
                  { label: "Verified organizations", value: count?.verified ?? 0, icon: CheckCircle2, tint: "bg-emerald-50 text-emerald-700" },
                  { label: "Active agreements", value: count?.activeAgreements ?? 0, icon: LockKeyhole, tint: "bg-violet-50 text-violet-700" },
                  { label: "Pending access requests", value: count?.pendingRequests ?? 0, icon: AlertTriangle, tint: "bg-amber-50 text-amber-700" },
                ].map(k => <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className={`mb-3 grid h-10 w-10 place-items-center rounded-xl ${k.tint}`}><k.icon size={20}/></div><div className="text-2xl font-black text-slate-900">{k.value}</div><div className="mt-1 text-xs text-slate-500">{k.label}</div></div>)}
              </section>
              <section className="mt-5 grid gap-4 xl:grid-cols-[1.4fr_1fr]">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-4 flex items-center justify-between"><h3 className="font-extrabold">Business workspace status</h3><button onClick={() => go("profile")} className="text-xs font-bold text-blue-700">View profile <ChevronRight size={13} className="inline"/></button></div>
                  <div className="divide-y divide-slate-100">
                    {[["Organization verification",selected?.verificationStatus],["Organization status",selected?.status],["Agreement status",selected?.agreementStatus || "Not reported"],["Integration status",selected?.integrationStatus || "Not enabled"]].map(([label,value]) => <div key={label} className="flex items-center justify-between gap-3 py-3"><span className="text-sm text-slate-600">{label}</span><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ${statusTone(String(value))}`}>{String(value)}</span></div>)}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="mb-3 font-extrabold">Quick actions</h3>
                  <div className="grid gap-2">
                    <button onClick={() => go("staff")} className="flex items-center gap-3 rounded-xl bg-blue-50 p-3 text-left text-sm font-bold text-blue-800"><Users size={18}/> Manage staff and permissions</button>
                    <button onClick={() => go("inspections")} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-left text-sm font-bold text-slate-700"><Smartphone size={18}/> Start device inspection</button>
                    <button onClick={() => go("audit")} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-left text-sm font-bold text-slate-700"><ShieldCheck size={18}/> Review access and audit</button>
                  </div>
                </div>
              </section>
              <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-3 flex items-center justify-between"><h3 className="font-extrabold">Your organizations</h3><span className="text-xs text-slate-500">{dashboard.partners.length} workspace(s)</span></div>
                <div className="grid gap-3 md:grid-cols-2">{dashboard.partners.map(p => <button key={p._id} onClick={() => setSelectedId(p._id)} className={`rounded-xl border p-4 text-left ${selected?._id === p._id ? "border-blue-400 bg-blue-50/50" : "border-slate-200 hover:border-slate-300"}`}><div className="flex items-center justify-between gap-2"><span className="font-bold">{p.legalName}</span><span className={`rounded-full px-2 py-1 text-[9px] font-bold ring-1 ${statusTone(p.verificationStatus)}`}>{p.verificationStatus}</span></div><div className="mt-2 text-xs text-slate-500">{p.category} · {p.country}</div></button>)}</div>
              </section>
            </>
          ) : active === "inspections" || active === "verification" ? (
            <div className="grid gap-4 xl:grid-cols-[minmax(320px,0.85fr)_1.15fr]">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="font-extrabold">New device inspection</h2>
                <p className="mt-1 text-xs text-slate-500">Checks SIMTRACE internal device records only. It does not query GSMA, CEIR or carrier databases.</p>
                <form onSubmit={createInspection} className="mt-4 grid gap-3">
                  <label className="text-xs font-semibold">IMEI <span className="text-rose-600">*</span><input required inputMode="numeric" autoComplete="off" value={inspectionForm.imei} onChange={e=>setInspectionForm({...inspectionForm,imei:e.target.value})} placeholder="Enter 15-digit IMEI" className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"/></label>
                  <div className="flex flex-wrap gap-2"><button type="button" onClick={startIdentifierCamera} className="rounded-lg border px-3 py-2 text-xs font-bold">Open camera</button><button type="button" onClick={scanIdentifierCode} className="rounded-lg border px-3 py-2 text-xs font-bold">Scan QR / barcode</button><button type="button" onClick={stopIdentifierCamera} className="rounded-lg border px-3 py-2 text-xs font-bold">Stop camera</button></div><div className="mt-3 flex flex-wrap items-center gap-2"><label className="cursor-pointer rounded-lg border px-3 py-2 text-xs font-bold">Read printed label (experimental)<input type="file" accept="image/*" capture="environment" hidden onChange={e=>void runBusinessOcr(e.target.files?.[0])}/></label>{ocrCandidate&&<button type="button" onClick={()=>{setInspectionForm(v=>({...v,imei:ocrCandidate}));setOcrCandidate("");setOcrMessage("Candidate copied into the inspection form. Verify the value before submitting.");}} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">Confirm candidate</button>}</div>{ocrMessage&&<p className="mt-2 text-xs text-slate-600" role="status">{ocrMessage}{ocrCandidate?` Candidate: ${ocrCandidate}`:""}</p>}
                  <video ref={videoRef} playsInline muted className="max-h-52 w-full rounded-lg bg-slate-950" aria-label="Identifier camera preview"/>
                  {cameraMessage&&<p className="text-xs text-slate-600" role="status">{cameraMessage}</p>}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-xs font-semibold">Device type<select value={inspectionForm.deviceType} onChange={e=>setInspectionForm({...inspectionForm,deviceType:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="phone">Phone</option><option value="tablet">Tablet</option><option value="laptop">Laptop</option><option value="wearable">Wearable</option><option value="other">Other</option></select></label>
                    <label className="text-xs font-semibold">Brand<input value={inspectionForm.brand} onChange={e=>setInspectionForm({...inspectionForm,brand:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  </div>
                  <label className="text-xs font-semibold">Model<input value={inspectionForm.model} onChange={e=>setInspectionForm({...inspectionForm,model:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  <label className="text-xs font-semibold">Inspection purpose<input required minLength={3} value={inspectionForm.purpose} onChange={e=>setInspectionForm({...inspectionForm,purpose:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  <label className="text-xs font-semibold">Customer reference (optional)<input value={inspectionForm.customerReference} onChange={e=>setInspectionForm({...inspectionForm,customerReference:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  <label className="text-xs font-semibold">Transaction reference (optional)<input value={inspectionForm.transactionReference} onChange={e=>setInspectionForm({...inspectionForm,transactionReference:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  <button disabled={inspectionBusy || !selected} className="rounded-lg bg-blue-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{inspectionBusy ? "Processing…" : "Create inspection"}</button>
                </form>
              </section>
              <section className="space-y-4">
                {selectedInspection && <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-extrabold">Inspection {selectedInspection.inspectionRef}</h3><span className="rounded-full bg-white px-3 py-1 text-xs font-bold">{selectedInspection.status}</span></div>
                  {selectedInspection.verification ? <div className="mt-3 rounded-xl bg-white p-4"><div className="font-bold">{selectedInspection.verification.result.replaceAll("_"," ")}</div><p className="mt-1 text-sm text-slate-600">{selectedInspection.verification.message}</p><p className="mt-2 text-xs text-slate-500">Source: SIMTRACE internal device records · {new Date(selectedInspection.verification.checkedAt).toLocaleString()}</p></div> : <p className="mt-2 text-sm text-slate-600">Inspection created. Run verification to retrieve its result.</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {!selectedInspection.verification && <button disabled={inspectionBusy} onClick={()=>verifyInspection(selectedInspection)} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">Verify device</button>}
                    {selectedInspection.verification && <button disabled={inspectionBusy} onClick={()=>loadDeviceHistory(selectedInspection)} className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-bold text-blue-800">Device identity & history</button>}
                    {selectedInspection.verification && <button disabled={inspectionBusy} onClick={()=>generateBusinessReport(selectedInspection)} className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-bold text-blue-800">Generate report</button>}
                    {selectedInspection.verification && selectedInspection.status !== "completed" && <button disabled={inspectionBusy} onClick={()=>completeInspection(selectedInspection)} className="rounded-lg border px-3 py-2 text-xs font-bold">Complete inspection</button>}
                  </div>
                </div>}
                {deviceHistory && selectedInspection?._id && <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-extrabold">Canonical device history</h3><span className="text-[11px] text-slate-500">{(deviceHistory.events||[]).filter((ev:any)=>["DEVICE_INSPECTED","REPAIR_LIFECYCLE_EVENT"].includes(ev.eventType)).length} visible repeat encounter events · external registry not checked</span></div><p className="mt-1 text-xs text-slate-500">Repeat encounters are indicators only, not proof of wrongdoing. Other organizations' customer details and private notes are not exposed.</p><div className="mt-4 divide-y">{(deviceHistory.events||[]).map((ev:any)=><div key={ev.eventId} className="py-3"><div className="flex flex-wrap justify-between gap-2"><b className="text-xs">{String(ev.eventType||"EVENT").replaceAll("_"," ")}</b><span className="text-[11px] text-slate-500">{ev.occurredAt?new Date(ev.occurredAt).toLocaleString():"Time unavailable"}</span></div><div className="mt-1 text-xs text-slate-600">{ev.reference||ev.sourceRecordId||"Source record"} · {ev.result||ev.status||ev.verificationStatus||ev.action||"Recorded event"}</div></div>)}{!(deviceHistory.events||[]).length&&<p className="py-5 text-sm text-slate-500">No additional authorized history events were returned.</p>}</div></div>}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center justify-between"><h3 className="font-extrabold">Inspection history</h3><button onClick={()=>loadBusinessData().catch(e=>setError(e.message))} className="text-xs font-bold text-blue-700">Refresh</button></div>
                  <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-2">Reference</th><th className="p-2">IMEI</th><th className="p-2">Result</th><th className="p-2">Status</th><th className="p-2">Action</th></tr></thead><tbody className="divide-y">{inspections.map(i=><tr key={i._id}><td className="p-2 font-bold">{i.inspectionRef}</td><td className="p-2">{i.maskedImei}</td><td className="p-2">{i.verification?.result?.replaceAll("_"," ") || "Not checked"}</td><td className="p-2">{i.status}</td><td className="p-2"><button onClick={()=>setSelectedInspection(i)} className="font-bold text-blue-700">Open</button></td></tr>)}{!inspections.length && <tr><td colSpan={5} className="p-6 text-center text-slate-500">No inspections recorded yet.</td></tr>}</tbody></table></div>
                </div>
                {reportPreview && <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between"><h3 className="font-extrabold">Report {reportPreview.reportRef}</h3><button onClick={()=>window.print()} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">Print / Save PDF</button></div><pre className="mt-3 whitespace-pre-wrap text-xs">{JSON.stringify(reportPreview.snapshot,null,2)}</pre></div>}
              </section>
            </div>
          ) : active === "reports" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-extrabold">Inspection reports</h2><div className="mt-4 divide-y">{businessReports.map(r=><div key={r._id} className="flex items-center justify-between gap-3 py-3"><div><div className="text-sm font-bold">{r.reportRef}</div><div className="text-xs text-slate-500">Inspection {r.inspectionId} · {new Date(r.createdAt).toLocaleString()}</div></div><button onClick={async()=>{try{const d=await api.get(`/api/business/reports/${r._id}`,businessHeaders);setReportPreview(d.report);}catch(e:any){setError(e.message)}}} className="text-xs font-bold text-blue-700">View report</button></div>)}{!businessReports.length&&<p className="py-8 text-center text-sm text-slate-500">No reports generated.</p>}</div>{reportPreview && <div className="mt-5 rounded-xl border p-4"><div className="flex items-center justify-between"><h3 className="font-bold">{reportPreview.reportRef}</h3><button onClick={()=>window.print()} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">Print / Save PDF</button></div><pre className="mt-3 whitespace-pre-wrap text-xs">{JSON.stringify(reportPreview.snapshot,null,2)}</pre></div>}</section>
          ) : active === "procurement" ? (
            <section className="space-y-4">
              <div className="grid gap-4 xl:grid-cols-2">
                <form onSubmit={createSupplier} className="rounded-2xl border bg-white p-5 space-y-3"><h2 className="font-extrabold">Register supplier</h2>
                  <label className="block text-xs font-semibold">Supplier name<input required value={supplierForm.name} onChange={e=>setSupplierForm({...supplierForm,name:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  <label className="block text-xs font-semibold">Email<input type="email" value={supplierForm.email} onChange={e=>setSupplierForm({...supplierForm,email:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  <label className="block text-xs font-semibold">Phone<input value={supplierForm.phone} onChange={e=>setSupplierForm({...supplierForm,phone:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  <label className="block text-xs font-semibold">Categories (comma separated)<input value={supplierForm.categories} onChange={e=>setSupplierForm({...supplierForm,categories:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  <button className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white">Save supplier</button>
                </form>
                <form onSubmit={createPurchaseOrder} className="rounded-2xl border bg-white p-5 space-y-3"><h2 className="font-extrabold">Create purchase order</h2>
                  <label className="block text-xs font-semibold">Supplier<select required value={poForm.supplierId} onChange={e=>setPoForm({...poForm,supplierId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Select supplier</option>{suppliers.map(x=><option key={x._id} value={x._id}>{x.name}</option>)}</select></label>
                  <label className="block text-xs font-semibold">Receiving branch<select required value={poForm.branchId} onChange={e=>setPoForm({...poForm,branchId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Select branch</option>{branches.map(x=><option key={x._id} value={x._id}>{x.name}</option>)}</select></label>
                  <label className="block text-xs font-semibold">Inventory item<select required value={poForm.itemId} onChange={e=>setPoForm({...poForm,itemId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Select item</option>{inventoryItems.filter(x=>!poForm.branchId||x.branchId===poForm.branchId).map(x=><option key={x._id} value={x._id}>{x.sku} · {x.name}</option>)}</select></label>
                  <div className="grid grid-cols-3 gap-2"><label className="text-xs font-semibold">Qty<input type="number" min="1" value={poForm.quantity} onChange={e=>setPoForm({...poForm,quantity:e.target.value})} className="mt-1 w-full rounded-lg border p-2 text-sm"/></label><label className="text-xs font-semibold">Unit cost<input type="number" min="0" step="0.01" value={poForm.unitCost} onChange={e=>setPoForm({...poForm,unitCost:e.target.value})} className="mt-1 w-full rounded-lg border p-2 text-sm"/></label><label className="text-xs font-semibold">Currency<input maxLength={3} value={poForm.currency} onChange={e=>setPoForm({...poForm,currency:e.target.value.toUpperCase()})} className="mt-1 w-full rounded-lg border p-2 text-sm"/></label></div>
                  <button className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white">Create draft</button>
                </form>
              </div>
              <div className="rounded-2xl border bg-white p-5"><h2 className="font-extrabold">Suppliers & purchase orders</h2><div className="mt-3 grid gap-3 md:grid-cols-2"><div><h3 className="text-sm font-bold">Suppliers ({suppliers.length})</h3>{suppliers.map(x=><div key={x._id} className="border-b py-2 text-xs">{x.name} · {x.status}</div>)}</div><div><h3 className="text-sm font-bold">Purchase orders ({purchaseOrders.length})</h3>{purchaseOrders.map(x=><div key={x._id} className="border-b py-2 text-xs"><b>{x.orderRef}</b> · {x.status} · {(x.totalMinor/100).toFixed(2)} {x.currency}<div className="mt-1 flex flex-wrap gap-2">{x.status==="draft"&&<button onClick={async()=>{try{await api.post(`/api/business/purchase-orders/${x._id}/submit`,{},businessHeaders);await loadOperations();}catch(e:any){setError(e.message)}}} className="font-bold text-blue-700">Submit</button>}{x.status==="submitted"&&<button onClick={async()=>{try{await api.post(`/api/business/purchase-orders/${x._id}/approve`,{},businessHeaders);await loadOperations();}catch(e:any){setError(e.message)}}} className="font-bold text-emerald-700">Approve (checker)</button>}{x.status==="approved"&&<button onClick={async()=>{try{await api.post(`/api/business/purchase-orders/${x._id}/mark-sent`,{},businessHeaders);await loadOperations();setNotice("Purchase order marked sent by staff; no supplier confirmation is implied.");}catch(e:any){setError(e.message)}}} className="font-bold text-blue-700">Mark sent</button>}{["approved","sent","partially_received"].includes(x.status)&&<button onClick={async()=>{try{const lines=x.lines.filter((l:any)=>l.receivedQuantity<l.quantity).map((l:any)=>({itemId:l.itemId,quantity:l.quantity-l.receivedQuantity,rejectedQuantity:0}));if(!lines.length)return;await api.post(`/api/business/purchase-orders/${x._id}/receive`,{idempotencyKey:crypto.randomUUID(),lines},businessHeaders);await loadOperations();}catch(e:any){setError(e.message)}}} className="font-bold text-emerald-700">Receive outstanding</button>}</div></div>)}</div></div></div>
              <div className="grid gap-4 xl:grid-cols-2">
                <form onSubmit={createStockTransfer} className="rounded-2xl border bg-white p-5 space-y-3"><h2 className="font-extrabold">Create inter-branch transfer</h2>
                  <label className="block text-xs font-semibold">Source branch<select required value={transferForm.sourceBranchId} onChange={e=>setTransferForm({...transferForm,sourceBranchId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Select source</option>{branches.map(x=><option key={x._id} value={x._id}>{x.name}</option>)}</select></label>
                  <label className="block text-xs font-semibold">Destination branch<select required value={transferForm.destinationBranchId} onChange={e=>setTransferForm({...transferForm,destinationBranchId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Select destination</option>{branches.filter(x=>x._id!==transferForm.sourceBranchId).map(x=><option key={x._id} value={x._id}>{x.name}</option>)}</select></label>
                  <label className="block text-xs font-semibold">Source item<select required value={transferForm.itemId} onChange={e=>setTransferForm({...transferForm,itemId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Select item</option>{inventoryItems.filter(x=>x.branchId===transferForm.sourceBranchId).map(x=><option key={x._id} value={x._id}>{x.sku} · {x.name} ({x.quantity})</option>)}</select></label>
                  <label className="block text-xs font-semibold">Quantity<input type="number" min="1" value={transferForm.quantity} onChange={e=>setTransferForm({...transferForm,quantity:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  <button className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white">Create transfer draft</button>
                </form>
                <div className="rounded-2xl border bg-white p-5"><h2 className="font-extrabold">Transfer register ({stockTransfers.length})</h2>{stockTransfers.map(x=><div key={x._id} className="border-b py-3 text-xs"><b>{x.transferRef}</b> · {x.status}<div className="mt-2 flex flex-wrap gap-3">{x.status==="draft"&&<button onClick={async()=>{try{await api.post(`/api/business/stock-transfers/${x._id}/submit`,{},businessHeaders);await loadOperations();}catch(e:any){setError(e.message)}}} className="font-bold text-blue-700">Submit</button>}{x.status==="submitted"&&<button onClick={async()=>{try{await api.post(`/api/business/stock-transfers/${x._id}/approve`,{},businessHeaders);await loadOperations();}catch(e:any){setError(e.message)}}} className="font-bold text-emerald-700">Approve</button>}{x.status==="approved"&&<button onClick={async()=>{try{await api.post(`/api/business/stock-transfers/${x._id}/dispatch`,{},businessHeaders);await loadOperations();}catch(e:any){setError(e.message)}}} className="font-bold text-blue-700">Dispatch</button>}{["in_transit","partially_received"].includes(x.status)&&<button onClick={async()=>{try{await api.post(`/api/business/stock-transfers/${x._id}/receive`,{idempotencyKey:crypto.randomUUID(),lines:x.lines.filter((l:any)=>l.receivedQuantity<l.quantity).map((l:any)=>({sourceItemId:l.sourceItemId,quantity:l.quantity-l.receivedQuantity}))},businessHeaders);await loadOperations();}catch(e:any){setError(e.message)}}} className="font-bold text-emerald-700">Receive outstanding</button>}</div><p className="mt-1 text-slate-500">Receipt requires destination SKU inventory to exist; in-transit stock is not available for sale.</p></div>)}</div>
              </div>
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Supplier records are internal records only. Purchase-order “sent” status is a staff record, not supplier confirmation. Transfers remain in transit until destination receiving is recorded.</p>
            </section>
          ) : active === "alerts" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-extrabold">Alerts & inspection cases</h2><div className="mt-4 divide-y">{businessCases.map(c=><div key={c._id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-2"><div className="font-bold">{c.caseRef} · {c.type.replaceAll("_"," ")}</div><span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800">{c.status}</span></div><div className="mt-1 text-xs text-slate-500">Severity: {c.severity} · Created {new Date(c.createdAt).toLocaleString()}</div><div className="mt-2 flex gap-2"><button onClick={async()=>{try{await api.patch(`/api/business/cases/${c._id}`,{status:"in_review",organizationId:selectedId});await loadBusinessData();}catch(e:any){setError(e.message)}}} className="text-xs font-bold text-blue-700">Move to review</button><button onClick={async()=>{const resolution=window.prompt("Enter resolution reason");if(!resolution)return;try{await api.patch(`/api/business/cases/${c._id}`,{status:"closed",resolution,organizationId:selectedId});await loadBusinessData();}catch(e:any){setError(e.message)}}} className="text-xs font-bold text-emerald-700">Resolve & close</button></div></div>)}{!businessCases.length&&<p className="py-8 text-center text-sm text-slate-500">No business inspection cases.</p>}</div></section>
          ) : active === "staff" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-extrabold">Staff & permissions</h2><p className="mt-1 text-xs text-slate-500">Memberships and roles returned by the institutional service.</p></div><button onClick={() => setStaffFormOpen(v => !v)} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">Invite existing SIMTRACE user</button></div>
              {staffFormOpen && <form onSubmit={inviteStaff} className="mb-5 grid gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-3"><label className="text-xs font-semibold">Existing SIMTRACE user ID<input required value={staffForm.userId} onChange={e => setStaffForm({...staffForm,userId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label><label className="text-xs font-semibold">Email (optional)<input type="email" value={staffForm.email} onChange={e => setStaffForm({...staffForm,email:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label><label className="text-xs font-semibold">Role<select value={staffForm.role} onChange={e => setStaffForm({...staffForm,role:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="request_officer">Request officer</option><option value="compliance_officer">Compliance officer</option></select></label><label className="text-xs font-semibold">Assigned branches<select multiple value={staffForm.branchIds} onChange={e=>setStaffForm({...staffForm,branchIds:Array.from(e.target.selectedOptions).map((o: HTMLOptionElement)=>o.value)})} className="mt-1 min-h-24 w-full rounded-lg border p-2.5 text-sm">{branches.map((b:any)=><option key={b._id} value={b._id}>{b.name} · {b.code}</option>)}</select></label><div className="md:col-span-2 rounded-lg border p-3"><div className="mb-2 text-xs font-bold">Least-privilege business permissions</div><div className="grid gap-2 sm:grid-cols-2">{[["business.inspection.read","Read inspections"],["business.inspection.create","Create inspections"],["business.verification.execute","Verify devices"],["business.customer.read","Read customers"],["business.customer.create","Create customers"],["business.transaction.read","Read transactions"],["business.transaction.create","Create transactions"],["business.inventory.read","Read inventory"],["business.inventory.manage","Manage inventory"],["business.inventory.move","Move stock"],["business.suppliers.read","Read suppliers"],["business.suppliers.manage","Manage suppliers"],["business.purchase_orders.read","Read purchase orders"],["business.purchase_orders.create","Create purchase orders"],["business.purchase_orders.approve","Approve purchase orders"],["business.purchase_orders.receive","Receive goods"],["business.stock_transfers.read","Read stock transfers"],["business.stock_transfers.create","Create stock transfers"],["business.stock_transfers.approve","Approve stock transfers"],["business.stock_transfers.dispatch","Dispatch transfers"],["business.stock_transfers.receive","Receive transfers"]].map(([perm,label])=><label key={perm} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={staffForm.permissions.includes(perm)} onChange={e=>setStaffForm({...staffForm,permissions:e.target.checked?[...staffForm.permissions,perm]:staffForm.permissions.filter(x=>x!==perm)})}/>{label}</label>)}</div></div><div className="flex gap-2 md:col-span-3"><button disabled={formBusy} className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white">{formBusy ? "Sending…" : "Send invitation"}</button><button type="button" onClick={() => setStaffFormOpen(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button></div><p className="text-[11px] text-slate-500 md:col-span-3">The existing API requires an already registered SIMTRACE account ID. Invitations expire after seven days and must be accepted by that account. Membership status is checked server-side on protected requests; email-only invitations are not supported.</p></form>}
              <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-3">User / Email</th><th className="p-3">Role</th><th className="p-3">Branches</th><th className="p-3">Status</th><th className="p-3">Joined / Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredStaff.map(m => <tr key={m._id}><td className="p-3 font-semibold">{m.email || m.userId}</td><td className="p-3">{m.role}</td><td className="p-3">{(m.branchIds||[]).map((id:string)=>branches.find((b:any)=>b._id===id)?.name||"Assigned branch").join(", ")||"No branch scope"}</td><td className="p-3"><span className={`rounded-full px-2 py-1 font-bold ring-1 ${statusTone(m.status)}`}>{m.status}</span></td><td className="p-3 text-slate-500">{m.joinedAt ? new Date(m.joinedAt).toLocaleDateString() : "—"}{m.role!=="owner"&&<div className="mt-1 flex gap-2">{m.status==="active"?<button onClick={()=>void updateStaffStatus(m,"suspended")} className="font-bold text-rose-700">Suspend</button>:m.status==="suspended"?<button onClick={()=>void updateStaffStatus(m,"active")} className="font-bold text-emerald-700">Reactivate</button>:null}{m.status!=="removed"&&<button onClick={()=>void updateStaffStatus(m,"removed")} className="font-bold text-slate-600">Remove</button>}</div>}</td></tr>)}{!filteredStaff.length && <tr><td colSpan={5} className="p-8 text-center text-slate-500">No staff memberships returned for this workspace.</td></tr>}</tbody></table></div>
            </section>
          ) : active === "profile" || active === "settings" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between"><h2 className="font-extrabold">Business profile & verification</h2><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ${statusTone(selected?.verificationStatus)}`}>{selected?.verificationStatus}</span></div>
              <dl className="grid gap-4 sm:grid-cols-2">{[["Legal name",selected?.legalName],["Category",selected?.category],["Country",selected?.country],["Registration number",selected?.registrationNumber],["Official email",selected?.officialEmail],["Website",selected?.website],["Business status",selected?.status],["Verification",selected?.verificationStatus]].map(([k,v]) => <div key={k} className="rounded-xl bg-slate-50 p-3"><dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{k}</dt><dd className="mt-1 break-words text-sm font-semibold">{v || "Not supplied"}</dd></div>)}</dl>
              <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">Organization profile editing and verification evidence are handled by the existing institutional workflow. This view does not imply approval or external integration activation.</p>
              <button onClick={() => window.location.assign("/institutional")} className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white">Open institutional verification & agreements</button>
            </section>
          ) : active === "customers" ? (
            <section className="grid gap-4 xl:grid-cols-[minmax(280px,0.8fr)_1.2fr]">
              <form onSubmit={createCustomer} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                <h2 className="font-extrabold">Register customer</h2>
                <label className="block text-xs font-semibold">Branch<select value={customerForm.branchId} onChange={e=>setCustomerForm({...customerForm,branchId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Organization-wide / unassigned</option>{branches.map(b=><option key={b._id} value={b._id}>{b.name}</option>)}</select></label>
                <label className="block text-xs font-semibold">Customer name<input required minLength={2} maxLength={160} value={customerForm.name} onChange={e=>setCustomerForm({...customerForm,name:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                <label className="block text-xs font-semibold">Phone<input value={customerForm.phone} onChange={e=>setCustomerForm({...customerForm,phone:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                <label className="block text-xs font-semibold">Email<input type="email" value={customerForm.email} onChange={e=>setCustomerForm({...customerForm,email:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={customerForm.communicationConsent} onChange={e=>setCustomerForm({...customerForm,communicationConsent:e.target.checked})}/> Customer consented to business communications</label>
                <button className="rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-bold text-white">Create customer</button>
                <p className="text-[11px] text-slate-500">Only necessary business contact details are collected. This record does not verify device ownership.</p>
              </form>
              <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between"><h2 className="font-extrabold">Customers</h2><span className="text-xs text-slate-500">{customers.length} records</span></div>
                <div className="mt-4 divide-y">{customers.map(c=><div key={c._id} className="py-3"><div className="text-sm font-bold">{c.name}</div><div className="text-xs text-slate-500">{c.customerRef} · {c.phone||"No phone"} · {c.email||"No email"}</div></div>)}{!customers.length&&<p className="py-8 text-center text-sm text-slate-500">No customer records yet.</p>}</div>
              </div>
            </section>
          ) : active === "transactions" ? (
            <section className="grid gap-4 xl:grid-cols-[minmax(280px,0.8fr)_1.2fr]">
              <form onSubmit={createTransaction} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"><h2 className="font-extrabold">Record transaction</h2>
                <label className="block text-xs font-semibold">Branch<select value={transactionForm.branchId} onChange={e=>setTransactionForm({...transactionForm,branchId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Organization-wide / unassigned</option>{branches.map(b=><option key={b._id} value={b._id}>{b.name}</option>)}</select></label>
                <label className="block text-xs font-semibold">Customer<select required value={transactionForm.customerId} onChange={e=>setTransactionForm({...transactionForm,customerId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Select customer</option>{customers.map(c=><option key={c._id} value={c._id}>{c.name} · {c.customerRef}</option>)}</select></label>
                <label className="block text-xs font-semibold">Type<select value={transactionForm.type} onChange={e=>setTransactionForm({...transactionForm,type:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm">{["device_purchase","device_sale","trade_in","repair_service","inspection","accessory_sale","other"].map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></label>
                <label className="block text-xs font-semibold">Description<input required value={transactionForm.description} onChange={e=>setTransactionForm({...transactionForm,description:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                <div className="grid grid-cols-2 gap-2"><label className="block text-xs font-semibold">Amount<input required type="number" min="0" step="0.01" value={transactionForm.amount} onChange={e=>setTransactionForm({...transactionForm,amount:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label><label className="block text-xs font-semibold">Currency<input required maxLength={3} value={transactionForm.currency} onChange={e=>setTransactionForm({...transactionForm,currency:e.target.value.toUpperCase()})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label></div>
                <button className="rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-bold text-white">Save transaction</button>
              </form>
              <div className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-extrabold">Recent transactions</h2><div className="mt-4 divide-y">{transactions.map(t=><div key={t._id} className="py-3"><div className="flex justify-between gap-3"><b className="text-sm">{t.transactionRef}</b><b className="text-sm">{(t.amountMinor/100).toFixed(2)} {t.currency}</b></div><div className="text-xs text-slate-500">{t.type.replaceAll("_"," ")} · {t.customerId?.name||"Customer"} · {new Date(t.createdAt).toLocaleString()}</div></div>)}{!transactions.length&&<p className="py-8 text-center text-sm text-slate-500">No transactions recorded.</p>}</div></div>
            </section>
          ) : active === "inventory" ? (
            <section className="space-y-4">
              <div className="grid gap-4 xl:grid-cols-2">
                <form onSubmit={createInventoryItem} className="rounded-2xl border bg-white p-5 space-y-3"><h2 className="font-extrabold">Add stock item</h2>
                  <label className="block text-xs font-semibold">Branch<select required value={inventoryForm.branchId} onChange={e=>setInventoryForm({...inventoryForm,branchId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Select branch</option>{branches.map(b=><option key={b._id} value={b._id}>{b.name}</option>)}</select></label>
                  {(["sku","name","category","unit","reorderLevel"] as const).map(k=><label key={k} className="block text-xs font-semibold">{k}<input required={k!=="unit"} value={inventoryForm[k]} onChange={e=>setInventoryForm({...inventoryForm,[k]:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>)}
                  <button className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white">Create item</button>
                </form>
                <form onSubmit={recordStockMovement} className="rounded-2xl border bg-white p-5 space-y-3"><h2 className="font-extrabold">Record stock movement</h2>
                  <label className="block text-xs font-semibold">Item<select required value={stockForm.itemId} onChange={e=>setStockForm({...stockForm,itemId:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Select item</option>{inventoryItems.map(i=><option key={i._id} value={i._id}>{i.sku} · {i.name} ({i.quantity})</option>)}</select></label>
                  <div className="grid grid-cols-2 gap-2"><label className="block text-xs font-semibold">Movement<select value={stockForm.type} onChange={e=>setStockForm({...stockForm,type:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm">{["opening","received","issued","sale","repair_consumption","return","adjustment","damaged"].map(v=><option key={v}>{v}</option>)}</select></label><label className="block text-xs font-semibold">Direction<select value={stockForm.direction} onChange={e=>setStockForm({...stockForm,direction:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="in">In</option><option value="out">Out</option></select></label></div>
                  <label className="block text-xs font-semibold">Quantity<input type="number" min="1" required value={stockForm.quantity} onChange={e=>setStockForm({...stockForm,quantity:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  <label className="block text-xs font-semibold">Reason<input required value={stockForm.reason} onChange={e=>setStockForm({...stockForm,reason:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>
                  <button className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white">Post movement</button>
                </form>
              </div>
              <div className="rounded-2xl border bg-white p-5"><h2 className="font-extrabold">Branch inventory</h2><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="p-2">SKU</th><th className="p-2">Item</th><th className="p-2">Branch</th><th className="p-2">On hand</th><th className="p-2">Reorder at</th></tr></thead><tbody>{inventoryItems.map(i=><tr key={i._id} className="border-b"><td className="p-2">{i.sku}</td><td className="p-2">{i.name}</td><td className="p-2">{branches.find(b=>b._id===i.branchId)?.name||"Branch"}</td><td className="p-2">{i.quantity}</td><td className="p-2">{i.reorderLevel}</td></tr>)}{!inventoryItems.length&&<tr><td colSpan={5} className="p-6 text-center text-slate-500">No inventory items.</td></tr>}</tbody></table></div></div>
            </section>
          ) : active === "branches" ? (
            <section className="grid gap-4 xl:grid-cols-[minmax(280px,0.8fr)_1.2fr]">
              <form onSubmit={createBranch} className="rounded-2xl border bg-white p-5 space-y-3"><h2 className="font-extrabold">Add branch</h2>
                {(["name","code","address","contactEmail"] as const).map(k=><label key={k} className="block text-xs font-semibold">{k}<input required={k==="name"||k==="code"} value={branchForm[k]} onChange={e=>setBranchForm({...branchForm,[k]:e.target.value})} className="mt-1 w-full rounded-lg border p-2.5 text-sm"/></label>)}
                <button className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white">Create branch</button>
              </form>
              <div className="rounded-2xl border bg-white p-5"><h2 className="font-extrabold">Business branches</h2><div className="mt-4 divide-y">{branches.map(b=><div key={b._id} className="flex flex-wrap justify-between gap-3 py-3"><div><b className="text-sm">{b.name}</b><div className="text-xs text-slate-500">{b.code} · {b.address||"No address"} · {b.status}</div></div><button onClick={async()=>{try{await api.patchWithHeaders(`/api/business/branches/${b._id}`,{status:b.status==="active"?"suspended":"active"},businessHeaders);setNotice("Branch status updated.");await loadOperations();}catch(e:any){setError(e?.message||"Branch update failed.");}}} className="rounded-lg border px-3 py-1.5 text-xs font-bold">{b.status==="active"?"Suspend":"Reactivate"}</button></div>)}{!branches.length&&<p className="py-8 text-center text-sm text-slate-500">No branches recorded.</p>}</div></div>
            </section>
          ) : active === "audit" ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-extrabold">Institutional audit</h2><p className="mt-1 text-xs text-slate-500">Read-only audit events for the current authorized organization.</p><button onClick={() => window.location.assign("/institutional")} className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white">Open existing institutional audit workspace</button></section>
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-3 flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-xl bg-amber-50 text-amber-700"><LockKeyhole size={22}/></div><div><h2 className="font-extrabold">{featureDescriptions[active]?.title || title}</h2><span className="text-[10px] font-bold uppercase tracking-wide text-amber-700">{featureDescriptions[active]?.state}</span></div></div>
              <p className="max-w-3xl text-sm leading-relaxed text-slate-600">{featureDescriptions[active]?.description}</p>
              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">This section is intentionally not populated with sample records. It will become operational when its dedicated backend workflow and authorization contract are implemented and tested.</div>
              {active === "subscription" && <button onClick={() => window.location.assign("/institutional")} className="mt-4 rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold">Review existing organization services</button>}
            </section>
          )}
          <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-[10px] text-slate-400"><span>SIMTRACE Business Account · Organization-scoped workspace</span><span>Access is governed by your active membership and permissions.</span></footer>
        </main>
      </div>
    </div>
  );
}
