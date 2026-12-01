'use client';

import React, { FormEvent, useCallback, useEffect, useMemo, useState, useRef } from 'react';
import {
  Activity, AlertTriangle, ArrowLeft, ArrowRight, Bell, Building2, CalendarClock, CheckCircle2,
  ChevronDown, ClipboardList, CreditCard, FileBarChart2, FileText, Gauge, HardDrive, HelpCircle,
  LayoutDashboard, LogOut, Menu, Package, Plus, Search, Settings, ShieldCheck, Smartphone,
  Stethoscope, Users, Wrench, X, RefreshCw, Clock3, CircleDollarSign, UserRound, MapPin,
  PanelLeftClose, PanelLeftOpen, ListChecks, ClipboardCheck, Inbox, ArrowUpRight
} from 'lucide-react';
import './repairer.css';
import { useAuth } from '../../lib/auth';
import { api } from '../../lib/api';

type Branch = { _id: string; code: string; name: string; address?: string; county?: string };
type Partner = { _id: string; legalName: string; displayName?: string; category: string; country: string; verificationStatus: string; status: string; registrationNumber?: string; officialEmail?: string; phone?: string };
type Job = { _id: string; repairRef: string; canonicalDeviceId?: string; identityResolution?: 'resolved'|'unresolved'|'conflict'; status: string; customer: { name: string; phone: string }; device: { type: string; brand?: string; model?: string; imeiMasked?: string; serialNumberMasked?: string; reportedFault: string }; diagnosis?: { findings?: string; customerSummary?: string; recommendedWork?: string }; quotations?: Array<{ version: number; totalAmount: number; currency: string; status: string }>; deviceVerification?: { inspectionRef: string; result: string; checkedAt: string; message: string; source: string }; dueAt?: string; createdAt: string; events?: Array<{ action: string; actorId: string; createdAt: string; note?: string }> };
type MetricSet = { total: number; received: number; diagnosis: number; awaitingApproval: number; inProgress: number; quality: number; collection: number; overdue: number };

const navGroups = [
  { label: 'WORKSPACE', items: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'activity', label: 'Activity & Updates', icon: Activity },
  ] },
  { label: 'REPAIR OPERATIONS', items: [
    { id: 'intake', label: 'Device Intake', icon: Inbox, action: true },
    { id: 'jobs', label: 'Repair Jobs', icon: ClipboardList },
    { id: 'diagnosis', label: 'Diagnosis', icon: Stethoscope },
    { id: 'quotations', label: 'Quotations', icon: FileText },
    { id: 'quality', label: 'Quality & Collection', icon: ClipboardCheck },
  ] },
  { label: 'CUSTOMER & STOCK', items: [
    { id: 'customers', label: 'Customers', icon: UserRound },
    { id: 'inventory', label: 'Parts & Inventory', icon: Package },
  ] },
  { label: 'INTELLIGENCE & REPORTS', items: [
    { id: 'verification', label: 'Device Intelligence', icon: ShieldCheck },
    { id: 'reports', label: 'Reports & Analytics', icon: FileBarChart2 },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ] },
  { label: 'PEOPLE & ORGANIZATION', items: [
    { id: 'staff', label: 'Staff & Permissions', icon: Users },
    { id: 'branches', label: 'Branches', icon: MapPin },
    { id: 'business', label: 'Business Profile', icon: Building2 },
  ] },
  { label: 'ACCOUNT & GOVERNANCE', items: [
    { id: 'subscription', label: 'Subscription & Usage', icon: CreditCard },
    { id: 'audit', label: 'Audit History', icon: ShieldCheck },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'help', label: 'Help & Support', icon: HelpCircle },
  ] },
];
const allNav = navGroups.flatMap(group => group.items);
const titles: Record<string, string> = Object.fromEntries(allNav.map(item => [item.id, item.label]));
const allowedTransitions: Record<string, string[]> = { received: ['intake_completed','cancelled'], intake_completed: ['inspection_pending','diagnosis_in_progress','cancelled'], inspection_pending: ['diagnosis_in_progress','on_hold'], diagnosis_in_progress: ['diagnosis_completed','on_hold','unrepairable'], diagnosis_completed: ['quotation_pending','awaiting_customer_approval'], quotation_pending: ['awaiting_customer_approval'], awaiting_customer_approval: ['approved','rejected','on_hold'], approved: ['awaiting_parts','repair_in_progress','cancelled'], awaiting_parts: ['repair_in_progress','on_hold','cancelled'], repair_in_progress: ['quality_check','on_hold','unrepairable'], quality_check: ['completed','repair_in_progress'], completed: ['ready_for_collection'], ready_for_collection: ['collected','disputed'], on_hold: ['diagnosis_in_progress','awaiting_customer_approval','awaiting_parts','repair_in_progress','cancelled'], unrepairable: ['ready_for_collection'], disputed: ['ready_for_collection','on_hold'] };
const statusLabels: Record<string, string> = {
  received: 'Received', intake_completed: 'Intake completed', inspection_pending: 'Inspection pending', diagnosis_in_progress: 'Diagnosis in progress', diagnosis_completed: 'Diagnosis completed', quotation_pending: 'Quotation pending', awaiting_customer_approval: 'Awaiting approval', approved: 'Approved', awaiting_parts: 'Awaiting parts', repair_in_progress: 'Repair in progress', quality_check: 'Quality check', completed: 'Completed', ready_for_collection: 'Ready for collection', collected: 'Collected', rejected: 'Rejected', cancelled: 'Cancelled', on_hold: 'On hold', unrepairable: 'Unrepairable', disputed: 'Disputed'
};
const statusTone = (status: string) => ['collected', 'completed', 'ready_for_collection', 'approved'].includes(status) ? 'good' : ['reported_stolen', 'reported_lost', 'suspicious', 'restricted', 'rejected', 'cancelled', 'disputed', 'unrepairable'].includes(status) ? 'danger' : ['on_hold', 'awaiting_customer_approval', 'awaiting_parts', 'quality_check'].includes(status) ? 'warning' : 'info';
const money = (value?: number) => new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 0 }).format(value || 0);
const routeFor = (section: string) => section === 'overview' ? '/repairer' : `/repairer/${section}`;

function navigate(path: string) {
  if (window.location.pathname === path) return;
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.dispatchEvent(new Event('simtrace:navigate'));
}

function Badge({ children, tone = 'info' }: { children: React.ReactNode; tone?: string }) {
  return <span className={`repair-badge repair-badge--${tone}`}>{children}</span>;
}
function StatCard({ label, value, note, icon: Icon, tone = 'blue', onClick }: any) {
  return <button onClick={onClick} className="repair-stat" type="button"><div className={`repair-stat__icon repair-stat__icon--${tone}`}><Icon size={19}/></div><div className="repair-stat__label">{label}</div><div className="repair-stat__value">{value}</div><div className="repair-stat__note">{note}</div></button>;
}


function DeviceIdentifierCapture({ onCandidate }: { onCandidate: (value: string, method: 'camera_barcode'|'camera_qr'|'ocr_candidate') => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraState, setCameraState] = useState('Camera is off. Manual entry remains available.');
  const [candidate, setCandidate] = useState('');
  const [captureMethod, setCaptureMethod] = useState<'camera_barcode'|'camera_qr'|'ocr_candidate'>('camera_barcode');
  const [ocrText, setOcrText] = useState('');
  const [busyCapture, setBusyCapture] = useState(false);
  const stop = useCallback(() => { streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null; if (videoRef.current) videoRef.current.srcObject = null; }, []);
  useEffect(() => () => stop(), [stop]);
  async function startCamera() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) { setCameraState('Camera is not supported in this browser. Enter the identifier manually.'); return; }
      stop(); const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      const Detector = (window as any).BarcodeDetector;
      if (!Detector) { setCameraState('Camera is active, but barcode/QR detection is not supported here. Use OCR image capture or manual entry.'); return; }
      const detector = new Detector({ formats: ['qr_code','code_128','code_39','ean_13','ean_8','data_matrix','pdf417'] }); setCameraState('Camera active. Point it at a device label or package barcode.');
      const scan = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try { const hits = await detector.detect(videoRef.current); if (hits?.length) { const raw = String(hits[0].rawValue || '').trim(); const digits = raw.replace(/\D/g,''); if (digits.length >= 14 && digits.length <= 17) { setCandidate(digits); setCaptureMethod(String(hits[0].format).includes('qr') ? 'camera_qr' : 'camera_barcode'); setCameraState('Candidate detected. Confirm it before use.'); stop(); return; } } } catch { /* keep scanning; manual fallback remains available */ }
        if (streamRef.current) window.setTimeout(scan, 350);
      };
      void scan();
    } catch (error: any) { setCameraState(error?.name === 'NotAllowedError' ? 'Camera permission was denied. Enter the identifier manually.' : 'Camera unavailable. Enter the identifier manually.'); stop(); }
  }
  async function runOcr(file?: File) {
    if (!file) return; setBusyCapture(true); setCandidate('');
    try {
      const TextDetector = (window as any).TextDetector;
      if (!TextDetector || typeof createImageBitmap !== 'function') { setCameraState('On-device OCR is not supported by this browser. If you have OCR text from a trusted device tool, paste it below or enter the identifier manually.'); return; }
      const bitmap = await createImageBitmap(file); const detector = new TextDetector(); const blocks = await detector.detect(bitmap); bitmap.close?.();
      const text = (blocks || []).map((b: any) => b.rawValue || '').join(' '); setOcrText(text);
      const candidates = text.match(/(?:\d[\s-]*){14,17}/g) || []; const value = candidates.map((x: string) => x.replace(/\D/g,'' )).find((x: string) => x.length >= 14 && x.length <= 17);
      if (value) { setCandidate(value); setCaptureMethod('ocr_candidate'); setCameraState('OCR candidate found. Review and confirm; OCR is not proof of device identity.'); }
      else setCameraState('No supported identifier candidate found. Correct or enter it manually.');
    } catch { setCameraState('OCR could not read this image. Enter the identifier manually.'); }
    finally { setBusyCapture(false); }
  }
  function findOcrCandidate() { const candidates = ocrText.match(/(?:\d[\s-]*){14,17}/g) || []; const value = candidates.map(x => x.replace(/\D/g,'')).find(x => x.length >= 14 && x.length <= 17); if (value) { setCandidate(value); setCaptureMethod('ocr_candidate'); setCameraState('OCR candidate found. Review and confirm; OCR is not proof of device identity.'); } else setCameraState('No valid IMEI candidate found in the supplied OCR text.'); }
  function confirm() { if (candidate) { onCandidate(candidate, captureMethod); setCandidate(''); setCameraState('Candidate transferred to the intake form.'); } }
  return <div className="repairer-capture-tools"><div className="repairer-capture-actions"><button type="button" className="repairer-btn secondary small" onClick={() => void startCamera()}>Scan barcode / QR</button><label className="repairer-btn secondary small">Capture label with OCR<input type="file" accept="image/*" capture="environment" hidden onChange={e => void runOcr(e.target.files?.[0])}/></label><button type="button" className="repairer-btn secondary small" onClick={stop}>Stop camera</button></div><video ref={videoRef} muted playsInline className="repairer-capture-video" style={{display: cameraState.includes('Camera active') ? 'block' : 'none'}}/><small className="repairer-muted">{busyCapture ? 'Reading image…' : cameraState}</small><label className="repairer-capture-ocr-label">OCR text / paste from authorized OCR tool<textarea value={ocrText} onChange={e => setOcrText(e.target.value)} rows={2} placeholder="OCR output is a candidate only; paste or review text here."/></label><button type="button" className="repairer-btn secondary small" onClick={findOcrCandidate} disabled={!ocrText.trim()}>Find identifier candidate</button>{candidate && <div className="repairer-capture-candidate"><b>Candidate: {candidate}</b><p>Check the value against the physical device label. It will not be submitted until you confirm.</p><button type="button" className="repairer-btn primary small" onClick={confirm}>Confirm candidate</button></div>}</div>;
}

export default function PhoneRepairerPage() {
  const { user, loading: authLoading, logout } = useAuth();
  const [partners, setPartners] = useState<Partner[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [dashboard, setDashboard] = useState<any>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [section, setSection] = useState(() => { const p = window.location.pathname.split('/')[2] || 'overview'; return titles[p] ? p : 'overview'; });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [expanded, setExpanded] = useState<string[]>(navGroups.map(group => group.label));
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [deviceHistory, setDeviceHistory] = useState<any>(null);
  const [auditEvents, setAuditEvents] = useState<any[]>([]);
  const [reportArtifacts, setReportArtifacts] = useState<any[]>([]);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [diagnosisOpen, setDiagnosisOpen] = useState(false);
  const [quotationOpen, setQuotationOpen] = useState(false);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [registration, setRegistration] = useState({ legalName: '', displayName: '', registrationNumber: '', officialEmail: '', phone: '', registeredAddress: '', country: 'KE' });
  const [intake, setIntake] = useState({ branchId: '', name: '', phone: '', email: '', communicationPreference: 'sms', type: 'phone', brand: '', model: '', imei: '', imei2: '', eid: '', meid: '', serialNumber: '', captureMethod: 'manual_entry', condition: '', accessories: '', reportedFault: '', consent: false });
  const [diagnosis, setDiagnosis] = useState({ findings: '', customerSummary: '', recommendedWork: '' });
  const [quotation, setQuotation] = useState({ partsAmount: '0', labourAmount: '0', otherAmount: '0', taxAmount: '0', notes: '' });
  const headers = useMemo(() => organizationId ? { 'X-SimTrace-Organization-Id': organizationId } : {}, [organizationId]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true); setError('');
    try {
      const data = await api.get('/api/institutional/dashboard');
      const repairPartners = (data.partners || []).filter((p: Partner) => p.category === 'repair_center');
      setPartners(repairPartners);
      const chosen = repairPartners.find((p: Partner) => p._id === organizationId) || repairPartners[0];
      if (chosen) {
        setOrganizationId(chosen._id);
        if (chosen.status === 'active' && chosen.verificationStatus === 'verified') {
          const orgHeaders = { 'X-SimTrace-Organization-Id': chosen._id };
          const [dash, list, branchList] = await Promise.all([api.repairerDashboard(orgHeaders), api.repairJobs({}, orgHeaders), api.get('/api/repairer/branches', orgHeaders).catch(() => ({ branches: [] }))]);
          setDashboard(dash); setJobs(list.jobs || []); setBranches(branchList.branches || []);
        } else { setDashboard({ organization: chosen, metrics: {} }); setJobs([]); setBranches([]); }
      } else { setDashboard(null); setJobs([]); setBranches([]); }
    } catch (e: any) { setError(e?.message || 'Unable to load the repair-centre workspace.'); }
    finally { setLoading(false); }
  }, [user, organizationId]);

  const loadAuditAndReports = useCallback(async () => {
    if (!organizationId) return;
    try {
      const [auditData, reportData] = await Promise.all([
        api.get('/api/repairer/audit-feed?limit=50', headers),
        api.get('/api/repairer/reports?limit=50', headers)
      ]);
      setAuditEvents(auditData.events || []);
      setReportArtifacts(reportData.reports || []);
    } catch (e: any) {
      setError(e?.message || 'Repairer audit or report history is unavailable.');
    }
  }, [organizationId, headers]);
  async function generateRepairReport(jobId: string, reportType: string = 'repair_history') {
    setBusy(true); setError('');
    try {
      const result = await api.post(`/api/repairer/repair-jobs/${jobId}/reports`, { reportType }, headers);
      setNotice(`Report ${result.report?.reportRef || ''} generated and stored privately.`);
      await loadAuditAndReports();
    } catch (e: any) { setError(e?.message || 'Unable to generate repair report.'); }
    finally { setBusy(false); }
  }
  async function downloadRepairReport(reportId: string, reportRef: string) {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000'}/api/repairer/reports/${reportId}/download`, { headers: { ...headers, Authorization: `Bearer ${localStorage.getItem('simtrace_token') || ''}` } });
      if (!response.ok) throw new Error('Report download was denied or unavailable.');
      const blob = await response.blob(); const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = `${reportRef}.pdf`; link.click(); URL.revokeObjectURL(url);
      await loadAuditAndReports();
    } catch (e: any) { setError(e?.message || 'Unable to download report.'); }
  }
  useEffect(() => { if (!authLoading && !user) window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`); }, [authLoading, user]);
  useEffect(() => { if (user) void load(); }, [user, load]);
  useEffect(() => { if (user && organizationId && ['audit','reports'].includes(section)) void loadAuditAndReports(); }, [user, organizationId, section, loadAuditAndReports]);
  useEffect(() => {
    const sync = () => {
      const parts = window.location.pathname.split('/').filter(Boolean); const part = parts[1] || 'overview';
      setSection(titles[part] ? part : 'overview'); setSidebarOpen(false);
      const jobId = parts[0] === 'repairer' && parts[1] === 'jobs' ? parts[2] : undefined;
      if (jobId && organizationId) api.repairJob(jobId, headers).then((data:any) => setSelectedJob(data.job)).catch(() => setError('The requested repair record is unavailable in your organization or branch scope.'));
      else setSelectedJob(null);
    };
    window.addEventListener('popstate', sync); return () => window.removeEventListener('popstate', sync);
  }, [organizationId, headers]);

  useEffect(() => {
    if (!selectedJob?.canonicalDeviceId || !organizationId) { setDeviceHistory(null); return; }
    let active = true;
    api.get(`/api/repairer/devices/${selectedJob.canonicalDeviceId}/history`, headers).then((data: any) => { if (active) setDeviceHistory(data); }).catch(() => { if (active) setDeviceHistory({ error: 'Device history is not available within this organization or branch scope.' }); });
    return () => { active = false; };
  }, [selectedJob?._id, selectedJob?.canonicalDeviceId, organizationId, headers]);
  const openJob = (job: Job) => { setSelectedJob(job); const target = `/repairer/jobs/${job._id}`; if (window.location.pathname !== target) navigate(target); };
  const closeJob = () => { setSelectedJob(null); if (/^\/repairer\/jobs\//.test(window.location.pathname)) navigate('/repairer/jobs'); };
  const selectSection = (id: string) => { if (id === 'intake') { setIntakeOpen(true); setSidebarOpen(false); return; } navigate(routeFor(id)); setSection(id); setSidebarOpen(false); };
  const goBack = () => window.history.back();
  const goForward = () => window.history.forward();
  const logoutNow = () => { logout(); window.location.assign('/login'); };
  const refresh = async () => { await load(); setNotice('Workspace data refreshed.'); };
  const filteredJobs = useMemo(() => jobs.filter(job => {
    const q = search.trim().toLowerCase(); const matches = !q || [job.repairRef, job.customer?.name, job.customer?.phone, job.device?.brand, job.device?.model, job.device?.imeiMasked].some(value => String(value || '').toLowerCase().includes(q));
    return matches && (!statusFilter || job.status === statusFilter);
  }), [jobs, search, statusFilter]);
  const metrics: MetricSet = dashboard?.metrics || { total: jobs.length, received: 0, diagnosis: 0, awaitingApproval: 0, inProgress: 0, quality: 0, collection: 0, overdue: 0 };

  async function submitRegistration(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await api.createInstitutionalPartner({ ...registration, category: 'repair_center', jurisdiction: 'KE' });
      setNotice('Repair-centre application submitted. SIMTRACE verification and approval are required before repair operations are enabled.'); setRegistrationOpen(false); setPartners(current => [result.partner, ...current]); setOrganizationId(result.partner._id); await load();
    } catch (e: any) { setError(e?.message || 'Unable to submit the repair-centre application.'); }
    finally { setBusy(false); }
  }
  async function submitIntake(event: FormEvent) {
    event.preventDefault(); if (!organizationId) return; setBusy(true); setError('');
    try {
      const result = await api.createRepairJob({ branchId: intake.branchId || undefined, customer: { name: intake.name, phone: intake.phone, email: intake.email || undefined, communicationPreference: intake.communicationPreference }, device: { type: intake.type, brand: intake.brand, model: intake.model, imei: intake.imei || undefined, imei2: intake.imei2 || undefined, eid: intake.eid || undefined, meid: intake.meid || undefined, captureMethod: intake.captureMethod, serialNumber: intake.serialNumber || undefined, condition: intake.condition, accessories: intake.accessories.split(',').map(v => v.trim()).filter(Boolean), reportedFault: intake.reportedFault }, consents: [{ scope: 'device_inspection_and_customer_data_processing', accepted: true, version: '1.0', method: 'in_person' }] }, headers);
      let createdJob = result.job; let checkNotice = '';
      const inspectionImei = intake.imei || intake.imei2;
      if (inspectionImei.length >= 15 && inspectionImei.length <= 17) {
        try {
          const idempotencyKey = `repair-${result.job._id}-${inspectionImei.slice(-4)}`;
          const createdInspection = await api.post('/api/business/inspections', { imei: inspectionImei, deviceType: intake.type, brand: intake.brand, model: intake.model, purpose: 'Repair-centre intake device intelligence check', customerReference: result.job.repairRef, idempotencyKey, branchId: intake.branchId || undefined }, headers);
          const verified = createdInspection.inspection?.verification ? createdInspection : await api.post(`/api/business/inspections/${createdInspection.inspection._id}/verify`, { idempotencyKey: `verify-${idempotencyKey}` }, headers);
          if (verified.inspection?._id && verified.inspection?.verification) {
            const linked = await api.attachRepairDeviceCheck(result.job._id, { inspectionId: verified.inspection._id }, headers); createdJob = linked.job;
            const risk = ['reported_lost','reported_stolen','suspicious','disputed','restricted','incomplete','unavailable'].includes(verified.inspection.verification.result);
            let acknowledgmentId: string | undefined;
            if (risk) {
              await api.post(`/api/repairer/inspections/${verified.inspection._id}/warning-presented`, { idempotencyKey: `present-${result.job._id}-${verified.inspection._id}` }, headers);
              if (window.confirm(`SIMTRACE verification warning: ${verified.inspection.verification.message}\n\nAcknowledge this warning and pause work for review?`)) {
                const ack = await api.post(`/api/repairer/inspections/${verified.inspection._id}/acknowledgments`, { decision: 'PAUSED_WORK', reason: 'Work paused pending authorized review', displayedAt: new Date().toISOString(), idempotencyKey: `ack-${result.job._id}-${verified.inspection._id}`, repairJobId: result.job._id }, headers);
                acknowledgmentId = ack.acknowledgment?._id;
              }
            }
            const receipt = await api.post(`/api/repairer/inspections/${verified.inspection._id}/receipt`, { repairJobId: result.job._id, acknowledgmentId, identifierType: intake.imei ? 'imei1' : 'imei2', captureMethod: intake.captureMethod }, headers);
            checkNotice = ` Device check: ${verified.inspection.verification.result.replaceAll('_',' ')}. Verification receipt ${receipt.receipt?.receiptRef || 'issued'}.`;
          } else checkNotice = ' Device check remains pending; no clear status has been assumed.';
        } catch (checkError: any) { checkNotice = ` Device check not completed: ${checkError?.message || 'verification unavailable'}. The repair intake was still saved.`; }
      } else if (intake.imei) checkNotice = ' Device identifier was captured for intake, but it did not meet the supported verification format; no clear status has been assumed.';
      setJobs(current => [createdJob, ...current]); setIntakeOpen(false); setIntake({ branchId: '', name: '', phone: '', email: '', communicationPreference: 'sms', type: 'phone', brand: '', model: '', imei: '', imei2: '', eid: '', meid: '', serialNumber: '', captureMethod: 'manual_entry', condition: '', accessories: '', reportedFault: '', consent: false }); setNotice(`Device received. Repair reference: ${result.job.repairRef}.${checkNotice}`); setSection('jobs'); navigate('/repairer/jobs');
    } catch (e: any) { setError(e?.message || 'Unable to create repair intake.'); }
    finally { setBusy(false); }
  }
  async function transition(job: Job, status: string, collectionConfirmed = false) {
    if (status === 'collected' && !window.confirm(`Confirm that device ${job.repairRef} has been physically handed back to the customer?`)) return;
    setBusy(true); setError('');
    try { const result = await api.transitionRepairJob(job._id, { status, collectionConfirmed, note: `Updated from repair-centre workspace` }, headers); setJobs(current => current.map(item => item._id === job._id ? result.job : item)); setSelectedJob(result.job); setNotice(`Repair ${job.repairRef} updated to ${statusLabels[status] || status}.`); }
    catch (e: any) { setError(e?.message || 'The repair status could not be updated.'); }
    finally { setBusy(false); }
  }
  async function saveDiagnosis(event: FormEvent) {
    event.preventDefault(); if (!selectedJob) return; setBusy(true);
    try { const result = await api.saveRepairDiagnosis(selectedJob._id, diagnosis, headers); setJobs(current => current.map(j => j._id === selectedJob._id ? result.job : j)); setSelectedJob(result.job); setDiagnosisOpen(false); setNotice('Diagnosis saved and recorded in the repair history.'); }
    catch (e: any) { setError(e?.message || 'Unable to save diagnosis.'); } finally { setBusy(false); }
  }
  async function saveQuotation(event: FormEvent) {
    event.preventDefault(); if (!selectedJob) return; setBusy(true);
    try { const body = { partsAmount: Number(quotation.partsAmount), labourAmount: Number(quotation.labourAmount), otherAmount: Number(quotation.otherAmount), taxAmount: Number(quotation.taxAmount), notes: quotation.notes }; const result = await api.createRepairQuotation(selectedJob._id, body, headers); setJobs(current => current.map(j => j._id === selectedJob._id ? result.job : j)); setSelectedJob(result.job); setQuotationOpen(false); setNotice('Quotation created. Customer approval is still required before repair work proceeds.'); }
    catch (e: any) { setError(e?.message || 'Unable to create quotation.'); } finally { setBusy(false); }
  }

  if (authLoading || (!user && !authLoading)) return <div className="repair-loading">Preparing secure workspace…</div>;
  const selectedPartner = partners.find(p => p._id === organizationId);
  const pageTitle = titles[section] || 'Overview';
  const openJobs = jobs.filter(j => !['collected', 'cancelled', 'rejected'].includes(j.status));

  return <div className="repairer-shell">
    {sidebarOpen && <button className="repairer-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
    <aside className={`repairer-sidebar ${sidebarOpen ? 'is-open' : ''} ${sidebarCollapsed ? 'is-collapsed' : ''}`}>
      <div className="repairer-brand"><div className="repairer-brand-mark"><Smartphone size={22}/></div>{!sidebarCollapsed && <div><strong>SIMTRACE</strong><span>REPAIR CENTRE</span></div>}<button className="repairer-sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar"><X size={18}/></button></div>
      <div className="repairer-org"><div className="repairer-org-icon"><Wrench size={17}/></div>{!sidebarCollapsed && <div className="repairer-org-text"><b>{selectedPartner?.displayName || selectedPartner?.legalName || 'Repair centre'}</b><span>{selectedPartner?.status === 'active' ? 'Business workspace' : 'Onboarding workspace'}</span></div>}</div>
      <nav className="repairer-nav" aria-label="Repair centre navigation">
        {navGroups.map(group => <div className="repairer-nav-group" key={group.label}><button className="repairer-group-heading" onClick={() => setExpanded(prev => prev.includes(group.label) ? prev.filter(x => x !== group.label) : [...prev, group.label])} title={group.label}>{!sidebarCollapsed && <><span>{group.label}</span><ChevronDown size={13} className={expanded.includes(group.label) ? '' : '-rotate-90'}/></>}</button>
          {(expanded.includes(group.label) || sidebarCollapsed) && group.items.map(item => <button key={item.id} title={item.label} className={`repairer-nav-item ${section === item.id ? 'active' : ''}`} onClick={() => selectSection(item.id)}><item.icon size={17}/>{!sidebarCollapsed && <span>{item.label}</span>}{!sidebarCollapsed && item.id === 'jobs' && <small>{openJobs.length}</small>}</button>)}
        </div>)}
      </nav>
      <div className="repairer-sidebar-bottom"><div className="repairer-help-card"><ShieldCheck size={18}/>{!sidebarCollapsed && <div><b>Secure workspace</b><span>Organization-scoped access</span></div>}</div><button className="repairer-nav-item repairer-logout" onClick={logoutNow}><LogOut size={17}/>{!sidebarCollapsed && <span>Sign out</span>}</button></div>
    </aside>

    <div className={`repairer-main ${sidebarCollapsed ? 'sidebar-small' : ''}`}>
      <header className="repairer-topbar">
        <div className="repairer-topbar-left"><button className="repairer-icon-btn mobile-only" onClick={() => setSidebarOpen(true)} aria-label="Open menu"><Menu size={19}/></button><button className="repairer-icon-btn desktop-only" onClick={() => setSidebarCollapsed(v => !v)} aria-label="Toggle sidebar">{sidebarCollapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}</button><div className="repairer-history"><button className="repairer-icon-btn" onClick={goBack} title="Go back"><ArrowLeft size={17}/></button><button className="repairer-icon-btn" onClick={goForward} title="Go forward"><ArrowRight size={17}/></button></div><div className="repairer-breadcrumb"><span>Repair Centre</span><b>/</b><strong>{pageTitle}</strong></div></div>
        <div className="repairer-topbar-right"><div className="repairer-live"><span/> Live workspace</div><button className="repairer-icon-btn" onClick={refresh} title="Refresh data"><RefreshCw size={17}/></button><button className="repairer-icon-btn" onClick={() => selectSection('notifications')} title="Notifications"><Bell size={17}/></button><div className="repairer-user"><div className="repairer-avatar">{(user?.name || user?.email || 'U').slice(0,1).toUpperCase()}</div><div><b>{user?.name || 'Account user'}</b><span>{user?.email || 'Repair centre team'}</span></div><button className="repairer-icon-btn" onClick={logoutNow} title="Sign out"><LogOut size={16}/></button></div></div>
      </header>
      <main className="repairer-content">
        <div className="repairer-page-head"><div><div className="repairer-eyebrow">SIMTRACE / BUSINESS WORKSPACE</div><h1>{pageTitle}</h1><p>{section === 'overview' ? 'A clear view of today’s repair-centre operations and customer commitments.' : `Manage ${pageTitle.toLowerCase()} in one secure, connected workspace.`}</p></div><div className="repairer-head-actions"><button className="repairer-btn secondary" onClick={refresh}><RefreshCw size={15}/> Refresh</button><button className="repairer-btn primary" onClick={() => setIntakeOpen(true)}><Plus size={16}/> New device intake</button></div></div>
        {error && <div className="repairer-alert error" role="alert"><AlertTriangle size={17}/><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss"><X size={16}/></button></div>}
        {notice && <div className="repairer-alert success" role="status"><CheckCircle2 size={17}/><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss"><X size={16}/></button></div>}

        {loading ? <div className="repairer-empty"><RefreshCw className="animate-spin" size={22}/> Loading repair-centre records…</div> : !partners.length ? <section className="repairer-onboarding"><div className="repairer-onboarding-icon"><Wrench size={28}/></div><Badge tone="warning">Registration required</Badge><h2>Set up your repair centre</h2><p>Register your repair business with SIMTRACE. Your application will enter verification review; operational device and repair functions remain restricted until approval.</p><button className="repairer-btn primary" onClick={() => setRegistrationOpen(true)}><Plus size={16}/> Register repair centre</button></section> : selectedPartner?.status !== 'active' || selectedPartner?.verificationStatus !== 'verified' ? <section className="repairer-pending"><div className="repairer-pending-icon"><Clock3 size={26}/></div><div><Badge tone="warning">Verification pending</Badge><h2>{selectedPartner?.legalName}</h2><p>Your repair-centre application is <b>{selectedPartner?.verificationStatus?.replaceAll('_', ' ')}</b>. Device intake, intelligence checks and repair operations will become available after SIMTRACE approves and activates the organization.</p><div className="repairer-progress"><span className={selectedPartner?.verificationStatus === 'submitted' ? 'current' : 'done'}>Submitted</span><span className={['under_review','verified'].includes(selectedPartner?.verificationStatus || '') ? 'current' : ''}>Review</span><span className={selectedPartner?.verificationStatus === 'verified' ? 'done' : ''}>Approved</span></div></div></section> : <>
          {section === 'overview' && <>
            <section className="repairer-welcome"><div><div className="repairer-eyebrow light">REPAIR OPERATIONS / TODAY</div><h2>Welcome back, {(user?.name || 'Team').split(' ')[0]}</h2><p>Keep every device, customer update and repair milestone moving with a single operational view.</p><div className="repairer-welcome-actions"><button className="repairer-btn white" onClick={() => setIntakeOpen(true)}><Plus size={16}/> Receive a device</button><button className="repairer-btn outline-white" onClick={() => selectSection('jobs')}>View repair queue <ArrowUpRight size={15}/></button></div></div><div className="repairer-welcome-art"><div className="repairer-art-ring ring-one"/><div className="repairer-art-ring ring-two"/><div className="repairer-art-device"><Smartphone size={50}/><span><CheckCircle2 size={16}/></span></div></div></section>
            <div className="repairer-section-title"><div><h2>Operational overview</h2><p>Live counts from repair records</p></div><span className="repairer-updated">Updated just now</span></div>
            <section className="repairer-stats-grid">
              <StatCard label="Active repair jobs" value={metrics.total ?? jobs.length} note="All recorded jobs" icon={ClipboardList} tone="blue" onClick={() => selectSection('jobs')}/>
              <StatCard label="New device intake" value={metrics.received ?? jobs.filter(j => ['received','intake_completed','inspection_pending'].includes(j.status)).length} note="Awaiting diagnosis" icon={Inbox} tone="violet" onClick={() => selectSection('jobs')}/>
              <StatCard label="Awaiting approval" value={metrics.awaitingApproval ?? jobs.filter(j => j.status === 'awaiting_customer_approval').length} note="Customer decision needed" icon={FileText} tone="amber" onClick={() => selectSection('quotations')}/>
              <StatCard label="Repairs in progress" value={metrics.inProgress ?? jobs.filter(j => ['approved','awaiting_parts','repair_in_progress'].includes(j.status)).length} note="Workshop queue" icon={Wrench} tone="green" onClick={() => selectSection('jobs')}/>
              <StatCard label="Quality checks" value={metrics.quality ?? jobs.filter(j => j.status === 'quality_check').length} note="Before collection" icon={ClipboardCheck} tone="cyan" onClick={() => selectSection('quality')}/>
              <StatCard label="Ready for collection" value={metrics.collection ?? jobs.filter(j => j.status === 'ready_for_collection').length} note="Customer follow-up" icon={CheckCircle2} tone="green" onClick={() => selectSection('quality')}/>
              <StatCard label="Overdue jobs" value={metrics.overdue ?? 0} note="Past expected date" icon={CalendarClock} tone="red" onClick={() => selectSection('jobs')}/>
              <StatCard label="Device risk cases" value="—" note="Check device intelligence" icon={ShieldCheck} tone="amber" onClick={() => selectSection('verification')}/>
            </section>
            <div className="repairer-dashboard-grid"><section className="repairer-panel repairer-recent"><div className="repairer-panel-head"><div><h3>Recent repair jobs</h3><p>Latest devices received by your centre</p></div><button className="repairer-text-btn" onClick={() => selectSection('jobs')}>View all <ArrowUpRight size={14}/></button></div><JobTable jobs={jobs.slice(0, 6)} onSelect={openJob}/></section><section className="repairer-panel"><div className="repairer-panel-head"><div><h3>Repair workflow</h3><p>Move devices through each controlled stage</p></div><ListChecks size={18}/></div><div className="repairer-workflow">{[['01','Device received','Intake & consent'],['02','Diagnosis','Technician findings'],['03','Quotation','Customer approval'],['04','Repair','Parts & workmanship'],['05','Quality check','Testing & sign-off'],['06','Collection','Verified handover']].map(([n,t,d]) => <div className="repairer-workflow-step" key={n}><b>{n}</b><div><strong>{t}</strong><span>{d}</span></div><CheckCircle2 size={15}/></div>)}</div></section></div>
          </>}
          {['jobs','diagnosis','quotations','quality'].includes(section) && <section className="repairer-panel"><div className="repairer-panel-head"><div><h3>{section === 'jobs' ? 'Repair job register' : section === 'diagnosis' ? 'Diagnosis queue' : section === 'quotations' ? 'Customer quotations' : 'Quality checks & collection'}</h3><p>Search and open a repair to inspect its full lifecycle.</p></div><button className="repairer-btn primary small" onClick={() => setIntakeOpen(true)}><Plus size={14}/> New intake</button></div><div className="repairer-table-tools"><div className="repairer-search"><Search size={16}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search repair ref, customer, phone or device…"/></div><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="">All statuses</option>{Object.entries(statusLabels).map(([value,label]) => <option value={value} key={value}>{label}</option>)}</select></div><JobTable jobs={filteredJobs.filter(j => section === 'diagnosis' ? ['diagnosis_in_progress','inspection_pending','intake_completed'].includes(j.status) : section === 'quotations' ? ['quotation_pending','awaiting_customer_approval','approved','rejected'].includes(j.status) : section === 'quality' ? ['quality_check','completed','ready_for_collection','collected'].includes(j.status) : true)} onSelect={openJob}/></section>}
          {section === 'intake' && <section className="repairer-panel"><div className="repairer-panel-head"><div><h3>Device intake</h3><p>Register a customer device and capture consent before processing.</p></div></div><button className="repairer-btn primary" onClick={() => setIntakeOpen(true)}><Plus size={16}/> Start new intake</button></section>}
          {section === 'customers' && <section className="repairer-panel"><div className="repairer-panel-head"><div><h3>Customer register</h3><p>Customers are derived from repair records; this view does not create duplicate customer identities.</p></div></div><div className="repairer-customer-grid">{Array.from(new Map<string, Job['customer']>(jobs.map(j => [j.customer.phone, j.customer])).values()).map(customer => <div className="repairer-customer" key={customer.phone}><div className="repairer-avatar">{customer.name.slice(0,1).toUpperCase()}</div><div><b>{customer.name}</b><span>{customer.phone}</span></div><Badge>{jobs.filter(j => j.customer.phone === customer.phone).length} jobs</Badge></div>)}</div></section>}
          {section === 'verification' && <section className="repairer-info-panel"><div className="repairer-info-icon"><ShieldCheck size={25}/></div><div><Badge tone="warning">SIMTRACE internal intelligence</Badge><h2>Device intelligence checks</h2><p>The business device verification service checks SIMTRACE internal device records and is not universal registry clearance. Use the authorized inspection workflow for a device identifier check; provider-unavailable responses must never be interpreted as a clear result.</p><button className="repairer-btn secondary" onClick={() => selectSection('jobs')}>Open repair jobs</button></div></section>}
          {section === 'inventory' && <InfoPanel icon={Package} title="Parts & inventory" detail="The supplied foundation does not yet expose a repair-centre parts catalogue, stock movement ledger or reservation API. This module is intentionally not represented as operational until its persistent backend and audit contract are implemented."/>}
          {section === 'reports' && <section className="repairer-panel"><div className="repairer-panel-head"><div><h3>Repair reports</h3><p>Generate PDFs from persisted repair records. Downloads are re-authorized and integrity checked.</p></div><Badge>Private reports</Badge></div><div className="repairer-report-grid"><div><span>Total repair jobs</span><b>{metrics.total ?? jobs.length}</b></div><div><span>Open repair jobs</span><b>{openJobs.length}</b></div><div><span>Available PDF reports</span><b>{reportArtifacts.length}</b></div></div><div className="repairer-detail-section"><h3>Generate report</h3>{jobs.slice(0,30).map(job=><div className="repairer-customer" key={job._id}><div><b>{job.repairRef}</b><span>{job.customer.name} · {statusLabels[job.status] || job.status}</span></div><button disabled={busy} className="repairer-btn secondary small" onClick={()=>void generateRepairReport(job._id,'repair_history')}>Generate PDF</button></div>)}</div><div className="repairer-detail-section"><h3>Report history</h3>{reportArtifacts.length ? reportArtifacts.map(report=><div className="repairer-customer" key={report._id}><div><b>{report.reportRef}</b><span>{report.reportType.replaceAll('_',' ')} · {new Date(report.createdAt).toLocaleString()} · SHA-256 recorded</span></div><button className="repairer-btn secondary small" onClick={()=>void downloadRepairReport(report._id,report.reportRef)}>Download</button></div>) : <p className="repairer-muted">No repairer PDF reports have been generated.</p>}</div></section>}
          {section === 'notifications' && <InfoPanel icon={Bell} title="Customer notifications" detail="Repair lifecycle records are persisted and intake events are queued through the existing SIMTRACE notification outbox. Live SMS/email delivery depends on configured providers. This dashboard does not claim delivery without provider receipts."/>}
          {section === 'staff' && <StaffPanel organizationId={organizationId}/ >}
          {section === 'branches' && <BranchPanel organizationId={organizationId} onChanged={load}/ >}
          {section === 'business' && <section className="repairer-panel"><div className="repairer-panel-head"><div><h3>Repair-centre profile</h3><p>Registered organization identity and verification status.</p></div><Badge tone={selectedPartner?.status === 'active' ? 'good' : 'warning'}>{selectedPartner?.status || 'pending'}</Badge></div><div className="repairer-profile-grid">{[['Legal name', selectedPartner?.legalName],['Trading name', selectedPartner?.displayName],['Registration number', selectedPartner?.registrationNumber],['Official email', selectedPartner?.officialEmail],['Telephone', selectedPartner?.phone],['Country', selectedPartner?.country]].map(([label,value]) => <div key={label}><span>{label}</span><b>{value || 'Not supplied'}</b></div>)}</div></section>}
          {section === 'subscription' && <InfoPanel icon={CreditCard} title="Subscription & usage" detail="The existing SIMTRACE commercial subscription and entitlement services remain authoritative. Repair-specific plan entitlements and quota consumption have not yet been certified, so this screen does not invent a plan, price or remaining allowance."/>}
           {section === 'audit' && <section className="repairer-panel"><div className="repairer-panel-head"><div><h3>Repairer audit chronology</h3><p>Authoritative events from the shared SIMTRACE AuditLog, filtered to this organization and your branch access.</p></div><button className="repairer-btn secondary small" onClick={()=>void loadAuditAndReports()}>Refresh</button></div>{auditEvents.length ? auditEvents.map(event=><div className="repairer-activity-row" key={event.eventRef}><div className="repairer-activity-dot"/><div><b>{String(event.action).replaceAll('_',' ')}</b><span>{event.metadata?.repairRef || event.resourceId || 'Repair event'} · Actor {event.actorId || 'system'}</span></div><time>{new Date(event.occurredAt).toLocaleString()}</time></div>) : <p className="repairer-muted">No audit events are available in the current authorized scope.</p>}</section>}
          {section === 'settings' && <InfoPanel icon={Settings} title="Workspace settings" detail="Account security and sign-in are managed through the shared SIMTRACE authentication system. Organization and staff changes remain governed by their dedicated services."/>}
          {section === 'activity' && <section className="repairer-panel"><div className="repairer-panel-head"><div><h3>Recent activity</h3><p>Activity timeline from repair job records.</p></div></div>{jobs.slice(0,12).map(job => <div className="repairer-activity-row" key={job._id}><div className="repairer-activity-dot"/><div><b>{job.repairRef} · {statusLabels[job.status] || job.status}</b><span>{job.customer.name} · {job.device.brand} {job.device.model}</span></div><time>{new Date(job.createdAt).toLocaleString()}</time></div>)}</section>}
          {section === 'help' && <InfoPanel icon={HelpCircle} title="Help & support" detail="For account access and platform support, use the existing SIMTRACE support channels. Include the repair reference when raising an operational issue; do not send full IMEI or customer identity details through public channels."/>}
        </>}
      </main>
      <footer className="repairer-footer"><span>SIMTRACE Repair Centre Workspace</span><span>Secure business operations · {new Date().getFullYear()}</span></footer>
    </div>

    {intakeOpen && <Modal title="Receive a device" onClose={() => setIntakeOpen(false)}><form onSubmit={submitIntake} className="repairer-form"><div className="repairer-form-section"><b>Customer information</b><div className="repairer-form-grid"><Field label="Customer name" required><input required value={intake.name} onChange={e => setIntake({...intake,name:e.target.value})}/></Field><Field label="Telephone" required><input required value={intake.phone} onChange={e => setIntake({...intake,phone:e.target.value})} placeholder="+254…"/></Field><Field label="Email (optional)"><input type="email" value={intake.email} onChange={e => setIntake({...intake,email:e.target.value})}/></Field><Field label="Communication preference"><select value={intake.communicationPreference} onChange={e => setIntake({...intake,communicationPreference:e.target.value})}><option value="sms">SMS</option><option value="email">Email</option><option value="none">No messages</option></select></Field></div></div><div className="repairer-form-section"><b>Device information</b><DeviceIdentifierCapture onCandidate={(value, method) => setIntake(current => ({...current, imei: value, captureMethod: method}))}/><div className="repairer-form-grid">{branches.length > 0 && <Field label="Repair branch"><select value={intake.branchId} onChange={e => setIntake({...intake,branchId:e.target.value})}><option value="">Organization-wide / choose later</option>{branches.map(branch => <option key={branch._id} value={branch._id}>{branch.name} · {branch.code}</option>)}</select></Field>}<Field label="Device type"><select value={intake.type} onChange={e => setIntake({...intake,type:e.target.value})}>{['phone','tablet','laptop','wearable','other'].map(x => <option key={x}>{x}</option>)}</select></Field><Field label="Brand"><input value={intake.brand} onChange={e => setIntake({...intake,brand:e.target.value})}/></Field><Field label="Model"><input value={intake.model} onChange={e => setIntake({...intake,model:e.target.value})}/></Field><Field label="IMEI 1"><input value={intake.imei} onChange={e => setIntake({...intake,imei:e.target.value.replace(/\D/g,'').slice(0,17)})} placeholder="15–17 digits"/></Field><Field label="IMEI 2 (dual-SIM)"><input value={intake.imei2} onChange={e => setIntake({...intake,imei2:e.target.value.replace(/\D/g,'').slice(0,17)})} placeholder="Optional second IMEI"/></Field><Field label="EID (eSIM)"><input value={intake.eid} onChange={e => setIntake({...intake,eid:e.target.value.replace(/\D/g,'').slice(0,32)})} placeholder="32 digits"/></Field><Field label="MEID"><input value={intake.meid} onChange={e => setIntake({...intake,meid:e.target.value.toUpperCase().replace(/[^0-9A-F]/g,'').slice(0,14)})} placeholder="14 hex characters"/></Field><Field label="Serial number"><input value={intake.serialNumber} onChange={e => setIntake({...intake,serialNumber:e.target.value})}/></Field><Field label="Accessories received"><input value={intake.accessories} onChange={e => setIntake({...intake,accessories:e.target.value})} placeholder="Charger, case…"/></Field><Field label="Physical condition" wide><textarea value={intake.condition} onChange={e => setIntake({...intake,condition:e.target.value})} rows={2}/></Field><Field label="Reported fault" required wide><textarea required value={intake.reportedFault} onChange={e => setIntake({...intake,reportedFault:e.target.value})} rows={3}/></Field></div></div><label className="repairer-consent"><input type="checkbox" checked={intake.consent} onChange={e => setIntake({...intake,consent:e.target.checked})}/><span>Customer has agreed to device inspection and necessary processing of the information supplied for this repair. Consent must be obtained before submission.</span></label><div className="repairer-modal-actions"><button type="button" className="repairer-btn secondary" onClick={() => setIntakeOpen(false)}>Cancel</button><button disabled={busy || !intake.consent} className="repairer-btn primary">{busy ? 'Saving intake…' : 'Create repair record'}</button></div></form></Modal>}
    {registrationOpen && <Modal title="Register repair centre" onClose={() => setRegistrationOpen(false)}><form onSubmit={submitRegistration} className="repairer-form"><p className="repairer-form-intro">This creates a verification application. It does not automatically activate device checks or repair operations.</p><div className="repairer-form-grid"><Field label="Registered business name" required><input required value={registration.legalName} onChange={e => setRegistration({...registration,legalName:e.target.value})}/></Field><Field label="Trading name"><input value={registration.displayName} onChange={e => setRegistration({...registration,displayName:e.target.value})}/></Field><Field label="Business registration number"><input value={registration.registrationNumber} onChange={e => setRegistration({...registration,registrationNumber:e.target.value})}/></Field><Field label="Official email"><input type="email" value={registration.officialEmail} onChange={e => setRegistration({...registration,officialEmail:e.target.value})}/></Field><Field label="Business phone"><input value={registration.phone} onChange={e => setRegistration({...registration,phone:e.target.value})}/></Field><Field label="Country code"><input maxLength={2} value={registration.country} onChange={e => setRegistration({...registration,country:e.target.value.toUpperCase()})}/></Field><Field label="Registered address" wide><textarea value={registration.registeredAddress} onChange={e => setRegistration({...registration,registeredAddress:e.target.value})}/></Field></div><div className="repairer-modal-actions"><button type="button" className="repairer-btn secondary" onClick={() => setRegistrationOpen(false)}>Cancel</button><button disabled={busy} className="repairer-btn primary">{busy ? 'Submitting…' : 'Submit for verification'}</button></div></form></Modal>}
    {selectedJob && <Modal title={`Repair ${selectedJob.repairRef}`} onClose={closeJob} wide><div className="repairer-job-detail"><div className="repairer-job-summary"><div><span>Current status</span><Badge tone={statusTone(selectedJob.status)}>{statusLabels[selectedJob.status] || selectedJob.status}</Badge></div><div><span>Customer</span><b>{selectedJob.customer.name}</b><small>{selectedJob.customer.phone}</small></div><div><span>Device</span><b>{[selectedJob.device.brand, selectedJob.device.model].filter(Boolean).join(' ') || selectedJob.device.type}</b><small>{selectedJob.device.imeiMasked || selectedJob.device.serialNumberMasked || 'Device identifier not captured'}</small></div></div><div className="repairer-detail-section"><h3>Reported fault</h3><p>{selectedJob.device.reportedFault}</p></div>{selectedJob.deviceVerification && <div className="repairer-detail-section"><h3>SIMTRACE device intelligence</h3><Badge tone={statusTone(selectedJob.deviceVerification.result)}>{selectedJob.deviceVerification.result.replaceAll('_',' ')}</Badge><p>{selectedJob.deviceVerification.message}</p><small className="repairer-muted">{selectedJob.deviceVerification.inspectionRef} · {new Date(selectedJob.deviceVerification.checkedAt).toLocaleString()}</small></div>}{selectedJob.diagnosis && <div className="repairer-detail-section"><h3>Diagnosis</h3><p>{selectedJob.diagnosis.customerSummary || selectedJob.diagnosis.findings}</p></div>}<div className="repairer-detail-section"><h3>Quotations</h3>{(selectedJob.quotations || []).length ? selectedJob.quotations?.map(q => <div className="repairer-quote-line" key={q.version}><span>Version {q.version} · {q.status}</span><b>{money(q.totalAmount)}</b>{q.status === 'awaiting_customer' && <div className="repairer-quote-actions"><button className="repairer-btn secondary small" onClick={async () => { const r = await api.decideRepairQuotation(selectedJob._id,{version:q.version,decision:'rejected'},headers); setSelectedJob(r.job); setJobs(current => current.map(j => j._id === r.job._id ? r.job : j)); }}>Record in-person rejection (staff attestation)</button><button className="repairer-btn primary small" onClick={async () => { const r = await api.decideRepairQuotation(selectedJob._id,{version:q.version,decision:'approved'},headers); setSelectedJob(r.job); setJobs(current => current.map(j => j._id === r.job._id ? r.job : j)); }}>Record in-person approval (staff attestation)</button></div>}</div>) : <p className="repairer-muted">No quotation has been issued.</p>}</div><div className="repairer-detail-section"><h3>Canonical device history</h3>{selectedJob.identityResolution === 'conflict' ? <p className="repairer-muted">Identifier conflict requires authorized review. This repair encounter is not linked to a canonical Device.</p> : selectedJob.identityResolution !== 'resolved' || !selectedJob.canonicalDeviceId ? <p className="repairer-muted">Device identity remains unresolved. The repair encounter is preserved without creating a new Device record.</p> : deviceHistory?.error ? <p className="repairer-muted">{deviceHistory.error}</p> : !deviceHistory ? <p className="repairer-muted">Loading authorized device history…</p> : <><p className="repairer-muted">History coverage: {deviceHistory.coverage?.complete ? 'complete' : 'partial'}. Internal SIMTRACE records only; no-match is not universal registry clearance.</p>{(deviceHistory.events || []).map((event: any) => <div className="repairer-activity-row" key={event.eventId}><div className="repairer-activity-dot"/><div><b>{String(event.eventType || event.action || 'Device event').replaceAll('_',' ')}</b><span>{event.reference || event.result || event.status || event.maskedValue || event.sourceSystem}</span></div><time>{event.occurredAt ? new Date(event.occurredAt).toLocaleString() : 'Time unavailable'}</time></div>)}</>}</div><div className="repairer-detail-section"><h3>Repair history</h3>{(selectedJob.events || []).slice().reverse().map((event,index) => <div className="repairer-activity-row" key={`${event.createdAt}-${index}`}><div className="repairer-activity-dot"/><div><b>{event.action.replaceAll('_',' ')}</b><span>{event.note || event.actorId}</span></div><time>{new Date(event.createdAt).toLocaleString()}</time></div>)}</div><div className="repairer-detail-actions">{['intake_completed','inspection_pending','diagnosis_in_progress'].includes(selectedJob.status) && <button className="repairer-btn secondary" onClick={() => { setDiagnosis({findings:'',customerSummary:'',recommendedWork:''}); setDiagnosisOpen(true); }}>Add diagnosis</button>}{['diagnosis_completed','quotation_pending','awaiting_customer_approval'].includes(selectedJob.status) && <button className="repairer-btn secondary" onClick={() => { setQuotation({partsAmount:'0',labourAmount:'0',otherAmount:'0',taxAmount:'0',notes:''}); setQuotationOpen(true); }}>Create quotation</button>}<select aria-label="Change repair status" value="" onChange={e => { if (e.target.value) void transition(selectedJob,e.target.value,e.target.value === 'collected'); }}><option value="">Update status…</option>{(allowedTransitions[selectedJob.status] || []).map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}</select></div></div></Modal>}
    {diagnosisOpen && selectedJob && <Modal title="Record diagnosis" onClose={() => setDiagnosisOpen(false)}><form className="repairer-form" onSubmit={saveDiagnosis}><Field label="Internal technical findings" required><textarea required rows={4} value={diagnosis.findings} onChange={e => setDiagnosis({...diagnosis,findings:e.target.value})}/></Field><Field label="Customer-facing summary" required><textarea required rows={3} value={diagnosis.customerSummary} onChange={e => setDiagnosis({...diagnosis,customerSummary:e.target.value})}/></Field><Field label="Recommended work"><textarea rows={3} value={diagnosis.recommendedWork} onChange={e => setDiagnosis({...diagnosis,recommendedWork:e.target.value})}/></Field><div className="repairer-modal-actions"><button type="button" className="repairer-btn secondary" onClick={() => setDiagnosisOpen(false)}>Cancel</button><button disabled={busy} className="repairer-btn primary">Save diagnosis</button></div></form></Modal>}
    {quotationOpen && selectedJob && <Modal title="Prepare customer quotation" onClose={() => setQuotationOpen(false)}><form className="repairer-form" onSubmit={saveQuotation}><div className="repairer-form-grid"><Field label="Parts (KES)"><input type="number" min="0" step="0.01" required value={quotation.partsAmount} onChange={e => setQuotation({...quotation,partsAmount:e.target.value})}/></Field><Field label="Labour (KES)"><input type="number" min="0" step="0.01" required value={quotation.labourAmount} onChange={e => setQuotation({...quotation,labourAmount:e.target.value})}/></Field><Field label="Other charges (KES)"><input type="number" min="0" step="0.01" value={quotation.otherAmount} onChange={e => setQuotation({...quotation,otherAmount:e.target.value})}/></Field><Field label="Tax (KES)"><input type="number" min="0" step="0.01" value={quotation.taxAmount} onChange={e => setQuotation({...quotation,taxAmount:e.target.value})}/></Field></div><div className="repairer-total">Estimated total <b>{money(Number(quotation.partsAmount)+Number(quotation.labourAmount)+Number(quotation.otherAmount)+Number(quotation.taxAmount))}</b></div><Field label="Quotation notes"><textarea rows={3} value={quotation.notes} onChange={e => setQuotation({...quotation,notes:e.target.value})}/></Field><p className="repairer-form-intro">This creates an awaiting-customer quotation. Staff-recorded in-person decisions are separate attestations; they are not authenticated customer-portal approvals. Repair work must remain gated until the applicable customer approval requirement is satisfied.</p><div className="repairer-modal-actions"><button type="button" className="repairer-btn secondary" onClick={() => setQuotationOpen(false)}>Cancel</button><button disabled={busy} className="repairer-btn primary">Issue quotation</button></div></form></Modal>}
  </div>;
}

function JobTable({ jobs, onSelect }: { jobs: Job[]; onSelect: (job: Job) => void }) {
  if (!jobs.length) return <div className="repairer-empty"><Inbox size={23}/><b>No repair records yet</b><span>New device intakes will appear here.</span></div>;
  return <div className="repairer-table-wrap"><table className="repairer-table"><thead><tr><th>Repair reference</th><th>Customer</th><th>Device</th><th>Status</th><th>Received</th><th/></tr></thead><tbody>{jobs.map(job => <tr key={job._id} onClick={() => onSelect(job)}><td><b className="repairer-ref">{job.repairRef}</b><small>{job.device.imeiMasked || job.device.serialNumberMasked || 'No device ID'}</small></td><td><b>{job.customer.name}</b><small>{job.customer.phone}</small></td><td><b>{[job.device.brand,job.device.model].filter(Boolean).join(' ') || job.device.type}</b><small>{job.device.reportedFault}</small></td><td><Badge tone={statusTone(job.status)}>{statusLabels[job.status] || job.status}</Badge></td><td>{new Date(job.createdAt).toLocaleDateString()}</td><td><ArrowUpRight size={16}/></td></tr>)}</tbody></table></div>;
}
function Field({ label, required, wide, children }: { label: string; required?: boolean; wide?: boolean; children: React.ReactNode }) { return <label className={`repairer-field ${wide ? 'wide' : ''}`}><span>{label}{required && <i> *</i>}</span>{children}</label>; }
function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) { return <div className="repairer-modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><section className={`repairer-modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><button className="repairer-icon-btn" onClick={onClose} aria-label="Close"><X size={19}/></button></header><div className="repairer-modal-body">{children}</div></section></div>; }
function InfoPanel({ icon: Icon, title, detail }: any) { return <section className="repairer-info-panel"><div className="repairer-info-icon"><Icon size={25}/></div><div><h2>{title}</h2><p>{detail}</p><Badge tone="warning">Not fully enabled</Badge></div></section>; }
function StaffPanel({ organizationId }: { organizationId: string }) {
  const [staff,setStaff] = useState<any[]>([]); const [error,setError] = useState(''); const [open,setOpen] = useState(false); const [busy,setBusy] = useState(false); const [branches,setBranches] = useState<any[]>([]);
  const [form,setForm] = useState({userId:'',email:'',role:'request_officer',branchIds:[] as string[],permissions:['repair.jobs.read','repair.jobs.create','repair.jobs.update','repair.jobs.diagnose'] as string[]});
  const refresh = useCallback(async () => { if (!organizationId) return; try { const [data,branchData] = await Promise.all([api.get(`/api/institutional/partners/${organizationId}/staff`),api.get('/api/repairer/branches',{'X-SimTrace-Organization-Id':organizationId}).catch(() => ({branches:[]}))]); setStaff(data.staff || []); setBranches(branchData.branches || []); } catch(e:any) { setError(e?.message || 'Staff list unavailable'); } },[organizationId]);
  useEffect(() => { void refresh(); }, [refresh]);
  const togglePermission = (permission:string) => setForm(current => ({...current,permissions:current.permissions.includes(permission)?current.permissions.filter(x=>x!==permission):[...current.permissions,permission]}));
  async function invite(event:FormEvent) { event.preventDefault(); setBusy(true); setError(''); try { await api.post(`/api/institutional/partners/${organizationId}/staff`,form); setOpen(false); setForm({userId:'',email:'',role:'request_officer',branchIds:[],permissions:['repair.jobs.read','repair.jobs.create','repair.jobs.update','repair.jobs.diagnose']}); await refresh(); } catch(e:any) { setError(e?.message || 'Unable to invite staff member'); } finally { setBusy(false); } }
  return <section className="repairer-panel"><div className="repairer-panel-head"><div><h3>Staff & permissions</h3><p>Invite existing SIMTRACE accounts and assign repair-specific access.</p></div><button className="repairer-btn primary small" onClick={()=>setOpen(v=>!v)}><Plus size={14}/> Invite staff</button></div>{error && <p className="repairer-muted" role="alert">{error}</p>}{staff.length ? staff.map((member:any) => <div className="repairer-customer" key={member._id}><div className="repairer-avatar"><Users size={16}/></div><div><b>{member.email || member.userId}</b><span>{member.role} · {member.status} · {member.branchIds?.length ? `${member.branchIds.length} branch(es)` : 'No branch assignment'}</span></div><Badge>{member.permissions?.filter((p:string)=>p.startsWith('repair.')).length || 0} repair permissions</Badge></div>) : <div className="repairer-empty">No staff members returned.</div>}
    {open && <form onSubmit={invite} className="repairer-form repairer-staff-form"><div className="repairer-form-grid"><Field label="Existing SIMTRACE user ID" required><input required minLength={3} value={form.userId} onChange={e=>setForm({...form,userId:e.target.value})}/></Field><Field label="Staff email (optional)"><input type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></Field><Field label="Organization role"><select value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="request_officer">Repair team member</option><option value="institution_admin">Organization administrator</option><option value="viewer">Read-only viewer</option></select></Field><Field label="Assigned branches"><select multiple value={form.branchIds} onChange={e=>setForm({...form,branchIds:Array.from(e.target.selectedOptions).map((option: HTMLOptionElement)=>option.value)})}>{branches.map(branch=><option key={branch._id} value={branch._id}>{branch.name} · {branch.code}</option>)}</select></Field></div><div className="repairer-permissions"><b>Repair permissions</b>{[['repair.jobs.read','View repair records'],['repair.jobs.create','Receive devices'],['repair.jobs.update','Update repair jobs'],['repair.jobs.diagnose','Record diagnosis'],['repair.jobs.quote','Prepare quotations'],['repair.branch.read','View assigned branches']].map(([permission,label])=><label key={permission}><input type="checkbox" checked={form.permissions.includes(permission)} onChange={()=>togglePermission(permission)}/>{label}</label>)}</div><div className="repairer-modal-actions"><button type="button" className="repairer-btn secondary" onClick={()=>setOpen(false)}>Cancel</button><button className="repairer-btn primary" disabled={busy}>{busy?'Sending invite…':'Send invitation'}</button></div><p className="repairer-form-intro">The invited person must accept the invitation through their SIMTRACE account before access becomes active. Use a least-privilege permission set.</p></form>}
  </section>;
}
function BranchPanel({organizationId,onChanged}:{organizationId:string;onChanged:()=>void}) {
  const [branches,setBranches]=useState<any[]>([]); const [error,setError]=useState(''); const [open,setOpen]=useState(false); const [busy,setBusy]=useState(false); const [form,setForm]=useState({code:'',name:'',address:'',county:'',country:'KE'});
  const refresh=useCallback(async()=>{try{const data=await api.get('/api/repairer/branches',{'X-SimTrace-Organization-Id':organizationId});setBranches(data.branches||[]);}catch(e:any){setError(e?.message||'Branches unavailable');}},[organizationId]);
  useEffect(()=>{void refresh();},[refresh]);
  async function create(event:FormEvent){event.preventDefault();setBusy(true);setError('');try{await api.post('/api/repairer/branches',form,{'X-SimTrace-Organization-Id':organizationId});setOpen(false);setForm({code:'',name:'',address:'',county:'',country:'KE'});await refresh();onChanged();}catch(e:any){setError(e?.message||'Unable to create branch.');}finally{setBusy(false);}}
  return <section className="repairer-panel"><div className="repairer-panel-head"><div><h3>Repair-centre branches</h3><p>Organization-scoped branches and workshop locations.</p></div><button className="repairer-btn primary small" onClick={()=>setOpen(v=>!v)}><Plus size={14}/> Add branch</button></div>{error&&<p className="repairer-muted" role="alert">{error}</p>}{branches.length?branches.map(branch=><div className="repairer-customer" key={branch._id}><div className="repairer-avatar"><MapPin size={16}/></div><div><b>{branch.name} · {branch.code}</b><span>{branch.address||branch.county||'Address not supplied'}</span></div><Badge tone="good">Active</Badge></div>):<div className="repairer-empty">No active branches are available to this membership.</div>}{open&&<form className="repairer-form repairer-staff-form" onSubmit={create}><div className="repairer-form-grid"><Field label="Branch code" required><input required value={form.code} onChange={e=>setForm({...form,code:e.target.value.toUpperCase()})}/></Field><Field label="Branch name" required><input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></Field><Field label="County"><input value={form.county} onChange={e=>setForm({...form,county:e.target.value})}/></Field><Field label="Address"><input value={form.address} onChange={e=>setForm({...form,address:e.target.value})}/></Field></div><div className="repairer-modal-actions"><button type="button" className="repairer-btn secondary" onClick={()=>setOpen(false)}>Cancel</button><button className="repairer-btn primary" disabled={busy}>{busy?'Creating…':'Create branch'}</button></div></form>}<p className="repairer-form-intro">Staff without an assigned branch cannot create or access branch-scoped repair records.</p></section>;
}
