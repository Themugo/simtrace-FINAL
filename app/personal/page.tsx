'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity, AlertTriangle, ArrowUpRight, Bell, CheckCircle2, ChevronRight,
  Fingerprint, HeartHandshake, MapPin, Plus, ScanSearch,
  ShieldCheck, Smartphone, Users, WalletCards
} from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { api } from '../../lib/api';
import PersonalAccountNav from '../../components/PersonalAccountNav';

type Device = { _id: string; imei?: string; make?: string; model?: string; status?: string; ownershipVerificationStatus?: string; deviceName?: string };
type Capacity = { guardians: { active: number; maximum: number; remaining: number }; dependants: { active: number; maximum: number; remaining: number } };
type RecentAlert = { _id: string; type: string; narrative?: string; message?: string; ts?: string; read?: boolean };

const services = [
  { href: '/devices', title: 'My devices', description: 'Register, view and manage your devices.', icon: Smartphone, tone: 'teal', action: 'Open devices' },
  { href: '/guardian', title: 'Family circle', description: 'Manage guardians, dependants and invitations.', icon: Users, tone: 'violet', action: 'Manage family' },
  { href: '/location', title: 'Location permissions', description: 'Control when and with whom location is shared.', icon: MapPin, tone: 'blue', action: 'Review permissions' },
  { href: '/personal/recovery', title: 'Recovery centre', description: 'Protect devices, follow lost-device reports and review sightings.', icon: AlertTriangle, tone: 'amber', action: 'Open recovery centre' },
  { href: '/imei', title: 'IMEI check', description: 'Check SIMTRACE device records before a purchase.', icon: ScanSearch, tone: 'cyan', action: 'Verify a device' },
  { href: '/alerts', title: 'Alerts & activity', description: 'See account, device and service notifications.', icon: Bell, tone: 'rose', action: 'View alerts' },
  { href: '/personal/preferences', title: 'Personal preferences', description: 'Control privacy, notifications and safety defaults.', icon: ShieldCheck, tone: 'teal', action: 'Manage preferences' },
  { href: '/personal/emergency', title: 'Emergency & safety', description: 'Activate panic or submit an authorized safety report.', icon: AlertTriangle, tone: 'rose', action: 'Open emergency tools' },
  { href: '/profile', title: 'Account & security', description: 'Update your profile and account security.', icon: Fingerprint, tone: 'slate', action: 'Account settings' },
];

export default function PersonalPortalPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [devices, setDevices] = useState<Device[]>([]);
  const [capacity, setCapacity] = useState<Capacity | null>(null);
  const [pendingInvitations, setPendingInvitations] = useState(0);
  const [recentAlerts, setRecentAlerts] = useState<RecentAlert[]>([]);
  const [alertsLoadFailed, setAlertsLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deviceLoadFailed, setDeviceLoadFailed] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) { router.replace('/login'); return; }
    if (!user) return;
    let alive = true;
    (async () => {
      setLoading(true); setError('');
      const results = await Promise.allSettled([
        api.myDevices(),
        api.get('/api/family-safety/relationships/capacity'),
        api.get('/api/family-safety/invitations/pending'),
        api.alerts({ page: '1', limit: '4' }),
      ]);
      if (!alive) return;
      if (results[0].status === 'fulfilled') { setDevices(Array.isArray(results[0].value) ? results[0].value : []); setDeviceLoadFailed(false); }
      else setDeviceLoadFailed(true);
      if (results[1].status === 'fulfilled') setCapacity(results[1].value);
      if (results[2].status === 'fulfilled') setPendingInvitations(results[2].value?.invitations?.length || 0);
      if (results[3].status === 'fulfilled') { setRecentAlerts(Array.isArray(results[3].value?.alerts) ? results[3].value.alerts : []); setAlertsLoadFailed(false); }
      else setAlertsLoadFailed(true);
      if (results.every((result) => result.status === 'rejected')) setError('Your account overview is temporarily unavailable. Your records have not been changed.');
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [user, authLoading, router]);

  const firstName = useMemo(() => user?.name?.trim()?.split(/\s+/)[0], [user?.name]);
  const activeDevices = devices.filter((device) => device.status?.toLowerCase() === 'active').length;
  const verifiedDevices = devices.filter((device) => device.ownershipVerificationStatus?.toLowerCase() === 'verified').length;
  const accountVerification = user?.email ? user.emailVerified : user?.phoneVerified;

  if (authLoading || loading) return <main className="pa-shell"><PersonalAccountNav /><div className="pa-loading"><span className="pa-spinner"/>Loading your personal space…</div></main>;

  return <main className="pa-shell">
    <style>{`
      .pa-shell{--pa-ink:#071A35;--pa-muted:#6c7d90;--pa-line:#e4ebf1;--pa-card:#fff;max-width:1240px;margin:0 auto;padding:28px clamp(16px,3vw,34px) 54px;color:var(--pa-ink)}
      .pa-topline{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px}.pa-eyebrow{display:flex;align-items:center;gap:8px;color:#0866E8;font-size:11px;font-weight:850;letter-spacing:.15em;text-transform:uppercase}.pa-eyebrow:before{content:'';width:7px;height:7px;border-radius:50%;background:#0866E8;box-shadow:0 0 0 4px #EAF4FF}
      .pa-profile-link{display:inline-flex;align-items:center;gap:7px;color:#52667b;text-decoration:none;font-size:12px;font-weight:700}
      .pa-hero{position:relative;overflow:hidden;display:grid;grid-template-columns:minmax(0,1.5fr) minmax(230px,.7fr);gap:24px;padding:clamp(24px,4vw,42px);border-radius:25px;background:linear-gradient(116deg,#071A35 0%,#0B2344 58%,#0866E8 100%);color:white;box-shadow:0 16px 38px rgba(15,48,68,.13)}
      .pa-hero:after{content:'';position:absolute;width:340px;height:340px;border:1px solid rgba(255,255,255,.1);border-radius:50%;right:8%;top:-210px;box-shadow:0 0 0 35px rgba(255,255,255,.025),0 0 0 75px rgba(255,255,255,.02)}
      .pa-hero-copy,.pa-hero-side{position:relative;z-index:1}.pa-hero-label{font-size:11px;text-transform:uppercase;letter-spacing:.16em;color:#9CCFFF;font-weight:800}.pa-hero h1{font-size:clamp(29px,4.3vw,43px);line-height:1.08;letter-spacing:-.045em;margin:13px 0 12px;color:#fff}.pa-hero p{max-width:600px;color:#C7D9EC;font-size:14px;line-height:1.7;margin:0}.pa-hero-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:24px}.pa-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:11px;padding:12px 15px;text-decoration:none;font-size:12px;font-weight:850;transition:transform .15s,background .15s}.pa-btn:hover{transform:translateY(-1px)}.pa-btn-primary{background:#19C8F5;color:#041329}.pa-btn-ghost{border:1px solid rgba(255,255,255,.25);color:#fff;background:rgba(255,255,255,.07)}
      .pa-hero-side{align-self:stretch;display:flex;flex-direction:column;justify-content:center;gap:12px}.pa-status-card{padding:17px;border:1px solid rgba(255,255,255,.16);border-radius:16px;background:rgba(255,255,255,.09);backdrop-filter:blur(8px)}.pa-status-head{display:flex;align-items:center;gap:9px;font-size:12px;font-weight:800;color:#EAF8FF}.pa-status-card p{font-size:11px;color:#C7D9EC;line-height:1.55;margin:9px 0 0}.pa-status-icon{display:grid;place-items:center;width:32px;height:32px;border-radius:10px;background:rgba(168,240,223,.16);color:#19C8F5}
      .pa-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px;margin:18px 0 30px}.pa-metric{display:flex;align-items:center;gap:14px;padding:18px;border:1px solid var(--pa-line);border-radius:16px;background:var(--pa-card);min-width:0}.pa-metric-icon{width:42px;height:42px;display:grid;place-items:center;border-radius:13px;flex:none}.pa-metric strong{display:block;font-size:24px;letter-spacing:-.04em;line-height:1.1}.pa-metric span{display:block;margin-top:5px;color:var(--pa-muted);font-size:11px;line-height:1.45}.pa-metric small{color:#0866E8;font-size:10px;font-weight:800}
      .pa-section-head{display:flex;align-items:end;justify-content:space-between;gap:16px;margin:31px 0 13px}.pa-section-head h2{font-size:19px;letter-spacing:-.025em;margin:0}.pa-section-head p{font-size:11px;color:var(--pa-muted);margin:5px 0 0}.pa-text-link{display:inline-flex;align-items:center;gap:5px;color:#0866E8;text-decoration:none;font-size:11px;font-weight:850;white-space:nowrap}
      .pa-content-grid{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(260px,.8fr);gap:14px}.pa-services{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}.pa-service{display:flex;gap:13px;align-items:flex-start;padding:17px;border:1px solid var(--pa-line);border-radius:16px;background:var(--pa-card);text-decoration:none;color:inherit;transition:border-color .15s,transform .15s,box-shadow .15s}.pa-service:hover{border-color:#8CCFFF;transform:translateY(-2px);box-shadow:0 9px 24px rgba(18,58,75,.06)}.pa-service-icon{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none}.pa-service h3{font-size:13px;margin:1px 0 5px;font-weight:850}.pa-service p{font-size:11px;color:var(--pa-muted);line-height:1.5;margin:0}.pa-service-foot{display:flex;align-items:center;gap:4px;color:#0866E8;font-size:10px;font-weight:850;margin-top:11px}.pa-teal{background:#EAF4FF;color:#0866E8}.pa-violet{background:#f0eaff;color:#7654bd}.pa-blue{background:#e7f1ff;color:#376fbd}.pa-amber{background:#fff3df;color:#ad711b}.pa-cyan{background:#e1f7fa;color:#168398}.pa-rose{background:#ffedf0;color:#bd5369}.pa-slate{background:#edf1f5;color:#52667b}
      .pa-side-stack{display:flex;flex-direction:column;gap:12px}.pa-panel{padding:18px;border:1px solid var(--pa-line);border-radius:16px;background:var(--pa-card)}.pa-panel h3{font-size:13px;margin:0 0 13px}.pa-family-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 0;border-top:1px solid #edf1f4}.pa-family-row:first-of-type{border-top:0}.pa-family-label{display:flex;align-items:center;gap:9px;color:#4e6277;font-size:11px}.pa-family-count{font-size:12px;font-weight:850}.pa-progress{height:5px;border-radius:9px;background:#edf2f5;margin-top:7px;overflow:hidden}.pa-progress i{display:block;height:100%;background:#0c9b8d;border-radius:9px}.pa-invite{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px;padding:12px;border-radius:12px;background:#f1faf8}.pa-invite span{font-size:11px;color:#496578}.pa-invite strong{display:block;font-size:18px;color:#0866E8}.pa-invite a{font-size:10px;color:#0866E8;font-weight:850;text-decoration:none}
      .pa-device-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}.pa-device{display:flex;align-items:center;gap:12px;padding:15px;border:1px solid var(--pa-line);border-radius:15px;background:#fff;min-width:0}.pa-device-icon{width:38px;height:38px;border-radius:11px;background:#eaf5f7;color:#177b84;display:grid;place-items:center;flex:none}.pa-device-main{min-width:0;flex:1}.pa-device strong{display:block;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pa-device small{display:block;color:var(--pa-muted);font-size:10px;margin-top:5px}.pa-device-state{font-size:9px;font-weight:850;color:#0866E8;background:#e7f8f3;border-radius:20px;padding:5px 7px;white-space:nowrap}.pa-empty,.pa-error,.pa-loading{padding:20px;border:1px dashed #cddbe2;border-radius:15px;background:#fbfdfe;color:#64788a;font-size:12px;line-height:1.6}.pa-empty{display:flex;align-items:center;gap:13px}.pa-empty p{margin:0;flex:1}.pa-empty a{white-space:nowrap}.pa-error{border-style:solid;border-color:#f0d7d7;background:#fffafa;color:#8a5555}.pa-trust{display:flex;align-items:flex-start;gap:9px;margin-top:25px;padding:14px 16px;border-radius:13px;background:#f0f8f7;color:#55716f;font-size:10px;line-height:1.6}.pa-trust svg{color:#0866E8;flex:none;margin-top:1px}.pa-trust a{color:#0866E8;font-weight:800}
      .pa-loading{display:flex;align-items:center;gap:10px;margin-top:28px}.pa-spinner{width:16px;height:16px;border:2px solid #d8e7e6;border-top-color:#0b9388;border-radius:50%;animation:pa-spin .8s linear infinite}@keyframes pa-spin{to{transform:rotate(360deg)}}
      @media(max-width:820px){.pa-hero{grid-template-columns:1fr}.pa-hero-side{display:grid;grid-template-columns:1fr 1fr}.pa-content-grid{grid-template-columns:1fr}.pa-side-stack{display:grid;grid-template-columns:1fr 1fr}}
      @media(max-width:600px){.pa-shell{padding-top:19px}.pa-topline{margin-bottom:13px}.pa-hero{padding:23px 20px;border-radius:20px}.pa-hero h1{font-size:31px}.pa-hero p{font-size:12px}.pa-hero-side{grid-template-columns:1fr}.pa-metrics{grid-template-columns:1fr 1fr;gap:9px;margin:12px 0 25px}.pa-metric{padding:13px;gap:10px}.pa-metric-icon{width:35px;height:35px}.pa-metric strong{font-size:20px}.pa-metric:last-child{grid-column:1/-1}.pa-services,.pa-device-list,.pa-side-stack{grid-template-columns:1fr}.pa-service{padding:14px}.pa-section-head{margin-top:25px}.pa-empty{align-items:flex-start;flex-wrap:wrap}.pa-empty p{min-width:70%}}
      @media(prefers-reduced-motion:reduce){.pa-spinner{animation:none}.pa-service,.pa-btn{transition:none}}
    `}</style>

    <div className="pa-topline">
      <div className="pa-eyebrow">SIMTRACE · Personal space</div>
      <Link className="pa-profile-link" href="/profile"> <Fingerprint size={15}/> Account settings <ArrowUpRight size={13}/></Link>
    </div>

    <section className="pa-hero">
      <div className="pa-hero-copy">
        <div className="pa-hero-label">Your account · Your control</div>
        <h1>{firstName ? `Welcome back, ${firstName}.` : 'Welcome to your personal space.'}</h1>
        <p>Your personal account is the centre of your SIMTRACE experience. Manage your devices, choose who is part of your family safety circle, and stay in control of your information from one place.</p>
        <div className="pa-hero-actions">
          <Link className="pa-btn pa-btn-primary" href="/devices"><Plus size={16}/> Register a device</Link>
          <Link className="pa-btn pa-btn-ghost" href="/guardian"><Users size={16}/> Manage family circle</Link>
        </div>
      </div>
      <div className="pa-hero-side">
        <div className="pa-status-card"><div className="pa-status-head"><span className="pa-status-icon"><ShieldCheck size={17}/></span> Account verification</div><p>{accountVerification === true ? "Your primary contact is verified." : accountVerification === false ? "Your primary contact is not verified yet. Complete verification to strengthen account recovery." : "No verified email or phone status is available for this account."} Family and location access remains permission- and consent-based.</p></div>
        <div className="pa-status-card"><div className="pa-status-head"><span className="pa-status-icon"><Activity size={17}/></span> Your account at a glance</div><p>{deviceLoadFailed ? 'Device information is temporarily unavailable.' : `${devices.length} registered device${devices.length === 1 ? '' : 's'} currently listed on your account.`} {pendingInvitations > 0 ? `${pendingInvitations} invitation${pendingInvitations === 1 ? '' : 's'} awaiting your attention.` : 'You can review your account activity at any time.'}</p></div>
      </div>
    </section>

    {error && <div className="pa-error" role="status" style={{marginTop:14}}>{error} <button onClick={()=>router.refresh()} style={{marginLeft:8}}>Retry</button></div>}

    <section className="pa-metrics" aria-label="Personal account summary">
      <article className="pa-metric"><span className="pa-metric-icon pa-teal"><Smartphone size={19}/></span><div><strong>{deviceLoadFailed ? '—' : devices.length}</strong><span>Registered devices</span>{!deviceLoadFailed && <small>{verifiedDevices} ownership verified · {activeDevices} active</small>}</div></article>
      <article className="pa-metric"><span className="pa-metric-icon pa-violet"><HeartHandshake size={19}/></span><div><strong>{capacity ? `${capacity.guardians.active}/${capacity.guardians.maximum || 2}` : '—'}</strong><span>Guardians connected to you</span></div></article>
      <article className="pa-metric"><span className="pa-metric-icon pa-blue"><Users size={19}/></span><div><strong>{capacity ? `${capacity.dependants.active}/${capacity.dependants.maximum || 2}` : '—'}</strong><span>People you guard</span></div></article>
    </section>

    <div className="pa-section-head"><div><h2>Your personal services</h2><p>Everything you need to manage your SIMTRACE account.</p></div><Link className="pa-text-link" href="/trust-center">How SIMTRACE works <ChevronRight size={14}/></Link></div>
    <section className="pa-content-grid">
      <div className="pa-services">
        {services.map(({href,title,description,icon:Icon,tone,action})=><Link className="pa-service" href={href} key={href}>
          <span className={`pa-service-icon pa-${tone}`}><Icon size={19}/></span><span style={{minWidth:0}}><h3>{title}</h3><p>{description}</p><span className="pa-service-foot">{action} <ChevronRight size={12}/></span></span>
        </Link>)}
      </div>
      <aside className="pa-side-stack">
        <section className="pa-panel"><h3>Your family circle</h3>
          <div className="pa-family-row"><span className="pa-family-label"><HeartHandshake size={15}/> Guardians for you</span><span className="pa-family-count">{capacity ? `${capacity.guardians.active} / ${capacity.guardians.maximum || 2}` : '—'}</span></div>
          <div className="pa-progress"><i style={{width:`${capacity ? Math.min(100,(capacity.guardians.active/(capacity.guardians.maximum || 2))*100) : 0}%`}}/></div>
          <div className="pa-family-row"><span className="pa-family-label"><Users size={15}/> People you guard</span><span className="pa-family-count">{capacity ? `${capacity.dependants.active} / ${capacity.dependants.maximum || 2}` : '—'}</span></div>
          <div className="pa-progress"><i style={{width:`${capacity ? Math.min(100,(capacity.dependants.active/(capacity.dependants.maximum || 2))*100) : 0}%`}}/></div>
          <div className="pa-invite"><span><strong>{pendingInvitations}</strong>Pending invitation{pendingInvitations === 1 ? '' : 's'}</span><Link href="/guardian">Review invitations <ChevronRight size={12}/></Link></div>
        </section>
        <section className="pa-panel"><h3>Quick actions</h3>
          <Link className="pa-family-row" href="/recovery" style={{textDecoration:'none'}}><span className="pa-family-label"><AlertTriangle size={15}/> Report a lost device</span><ChevronRight size={15}/></Link>
          <Link className="pa-family-row" href="/imei" style={{textDecoration:'none'}}><span className="pa-family-label"><ScanSearch size={15}/> Check an IMEI</span><ChevronRight size={15}/></Link>
          <Link className="pa-family-row" href="/alerts" style={{textDecoration:'none'}}><span className="pa-family-label"><Bell size={15}/> View notifications</span><ChevronRight size={15}/></Link>
          <Link className="pa-family-row" href="/profile" style={{textDecoration:'none'}}><span className="pa-family-label"><WalletCards size={15}/> Profile & security</span><ChevronRight size={15}/></Link>
        </section>
      </aside>
    </section>

    <div className="pa-section-head"><div><h2>Your devices</h2><p>Your registered devices and their current recorded status.</p></div><Link className="pa-text-link" href="/devices">Manage devices <ChevronRight size={14}/></Link></div>
    {deviceLoadFailed ? <div className="pa-error">We could not load your device records. This does not mean your account has no devices. <button onClick={()=>window.location.reload()}>Retry</button></div> : devices.length ? <section className="pa-device-list">{devices.slice(0,4).map((device)=><article className="pa-device" key={device._id}>
      <span className="pa-device-icon"><Smartphone size={18}/></span><div className="pa-device-main"><strong>{device.deviceName || [device.make,device.model].filter(Boolean).join(' ') || 'Registered device'}</strong><small>IMEI ending {String(device.imei || '').slice(-4) || '—'} · Ownership: {device.ownershipVerificationStatus || 'Not specified'}</small></div><span className="pa-device-state">{device.status || 'Status unknown'}</span>
    </article>)}</section> : <div className="pa-empty"><span className="pa-service-icon pa-teal"><Smartphone size={19}/></span><p><strong>No device records to show yet.</strong><br/>Register a device to begin building your device ownership record.</p><Link className="pa-text-link" href="/devices">Add device <ChevronRight size={13}/></Link></div>}

    <div className="pa-section-head"><div><h2>Recent activity</h2><p>Recent alerts and account events recorded for you.</p></div><Link className="pa-text-link" href="/alerts">All notifications <ChevronRight size={14}/></Link></div>
    {alertsLoadFailed ? <div className="pa-error">Recent activity is temporarily unavailable. Your alert history has not been changed. <Link href="/alerts">Open notifications</Link></div> : recentAlerts.length ? <section className="pa-panel" aria-label="Recent activity">{recentAlerts.map((alert)=><div className="pa-family-row" key={alert._id}><span className="pa-family-label"><Bell size={15}/><span><strong style={{display:'block',color:'#243b50'}}>{(alert.type || 'Account update').replace(/[._]/g,' ')}</strong><span style={{display:'block',fontSize:10,color:'#6c7d90'}}>{alert.narrative || alert.message || 'A SIMTRACE update was recorded.'}</span></span></span><span className="pa-family-count" style={{color:alert.read?'#8090a0':'#0866E8'}}>{alert.read?'Read':'New'}</span></div>)}</section> : <div className="pa-empty"><span className="pa-service-icon pa-blue"><Bell size={19}/></span><p><strong>No recent alerts.</strong><br/>New security, recovery and family updates will appear here when recorded.</p><Link className="pa-text-link" href="/alerts">Open alerts <ChevronRight size={13}/></Link></div>}

    <div className="pa-trust"><CheckCircle2 size={15}/><span>SIMTRACE is designed around your control. Family relationships, location access and safety features depend on the applicable consent, permissions and safeguards. <Link href="/trust-center">Explore privacy and safety</Link>.</span></div>
  </main>;
}
