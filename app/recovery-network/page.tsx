'use client';

import Link from 'next/link';
import { AlertTriangle, Bluetooth, EyeOff, Lock, MapPin, Radar, ShieldCheck, Smartphone } from 'lucide-react';

/**
 * Public explanation of the SIMTRACE recovery network.
 *
 * Replaces the retired "Autonomous Recovery Network" page (raw-IMEI case creation with fees and
 * rewards) and the community feed (public sightings with IMEIs, fabricated statistics). This page
 * makes no performance claims and publishes no sightings, identifiers or locations.
 */
const steps = [
  { icon: ShieldCheck, title: 'Protect before loss', text: 'Register your device, verify ownership and turn on recovery protection. Your phone then advertises a Bluetooth token that changes every 15 minutes and contains no IMEI, phone number, SIM or account identifier.' },
  { icon: AlertTriangle, title: 'Report it lost or stolen', text: 'Only the verified owner can open a recovery case. Tokens can be resolved only while that case is active, and only to that case.' },
  { icon: Radar, title: 'Participating phones listen', text: 'People who opt in let their SIMTRACE app listen for recovery beacons. When one is heard, the app uploads the token, the time, the signal strength and its own approximate position through a signed request.' },
  { icon: MapPin, title: 'The owner sees an approximate area', text: 'If a token matches an active case, the owner sees a labelled, approximate area near a participating phone, plus a confidence level. This is not proof of where the device is.' },
];

const limits = [
  'Detection is never guaranteed. It needs a participating phone within Bluetooth range, Bluetooth switched on, and an operating system that allows scanning at that moment.',
  'iPhones can advertise the recovery beacon only while the SIMTRACE app is open, so a missing iPhone is found mainly through its own consented location reports.',
  'Android and iOS limit background scanning, and some manufacturers stop background apps aggressively. Background detection is best-effort.',
  'SIMTRACE does not publish sightings, identifiers, locations or recovery statistics, and does not offer rewards or bounties.',
];

export default function RecoveryNetworkPage() {
  return <main className="rn-shell">
    <p className="rn-kicker">SIMTRACE recovery network</p>
    <h1>How the recovery network works</h1>
    <p className="rn-lede">A privacy-preserving way for SIMTRACE phones to help owners find lost or stolen devices. Participation is voluntary, can be withdrawn at any time, and never reveals who helped or who owns the device.</p>
    <div className="rn-actions">
      <Link className="rn-btn rn-primary" href="/personal/recovery"><ShieldCheck size={16}/> Open your recovery centre</Link>
      <Link className="rn-btn" href="/recovery"><AlertTriangle size={16}/> Report a lost or stolen device</Link>
    </div>

    <section className="rn-steps" aria-label="How it works">
      {steps.map(({ icon: Icon, title, text }, i) => <article key={title} className="rn-step"><span className="rn-num">{i + 1}</span><Icon size={20}/><h2>{title}</h2><p>{text}</p></article>)}
    </section>

    <section className="rn-grid">
      <article className="rn-card"><h2><EyeOff size={17}/> Privacy by design</h2><ul>
        <li>Participants never learn whether a detection matched a lost device. Owners never learn who the participants are or their exact positions.</li>
        <li>Detections that do not match an active case are discarded without location and deleted within 7 days.</li>
        <li>Case evidence is retained under the case's retention rules and legal holds, and is visible only to the owner (approximate) and authorised reviewers (audited).</li>
      </ul></article>
      <article className="rn-card"><h2><Lock size={17}/> Trust and abuse controls</h2><ul>
        <li>Every upload is signed with a hardware-held key of a registered SIMTRACE installation and protected against replay.</li>
        <li>Implausible detections (impossible travel, mocked or inaccurate positions, self-detection, excessive volume) are rejected or down-weighted.</li>
        <li>Participation can be suspended or revoked, and expires unless it is renewed with current consent.</li>
      </ul></article>
      <article className="rn-card"><h2><Bluetooth size={17}/> Help find lost devices</h2><p>Install the SIMTRACE app, enroll your phone, then open <strong>Recovery network</strong> and choose whether to participate. Read the terms shown in the app; you can stop at any time.</p></article>
      <article className="rn-card"><h2><Smartphone size={17}/> Honest limits</h2><ul>{limits.map((l) => <li key={l}>{l}</li>)}</ul></article>
    </section>

    <p className="rn-foot">If your device is stolen, report it to the police as well. Do not try to recover a device yourself; share your case reference with the authorities.</p>
    <style>{`
      .rn-shell{max-width:1120px;margin:0 auto;padding:36px clamp(16px,3vw,34px) 60px;color:#071A35}
      .rn-kicker{font-size:11px;text-transform:uppercase;letter-spacing:.16em;color:#0866E8;font-weight:800;margin:0}
      .rn-shell h1{font-size:clamp(28px,4vw,40px);letter-spacing:-.04em;margin:10px 0}
      .rn-lede{max-width:760px;color:#4a5d72;font-size:15px;line-height:1.6}
      .rn-actions{display:flex;gap:10px;flex-wrap:wrap;margin:18px 0 26px}
      .rn-btn{display:inline-flex;align-items:center;gap:7px;padding:11px 15px;border-radius:11px;border:1px solid #e4ebf1;background:#fff;color:#243b50;font-weight:800;font-size:13px;text-decoration:none}
      .rn-primary{background:#0866E8;color:#fff;border-color:#0866E8}
      .rn-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
      @media (max-width:900px){.rn-steps{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media (max-width:560px){.rn-steps{grid-template-columns:1fr}}
      .rn-step{position:relative;padding:18px;border:1px solid #e4ebf1;border-radius:16px;background:#fff;color:#0866E8}
      .rn-step h2{font-size:15px;color:#071A35;margin:10px 0 6px}.rn-step p{font-size:13px;color:#4a5d72;line-height:1.55;margin:0}
      .rn-num{position:absolute;top:14px;right:16px;font-weight:900;color:#c7d6e6}
      .rn-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px}
      @media (max-width:760px){.rn-grid{grid-template-columns:1fr}}
      .rn-card{padding:18px;border:1px solid #e4ebf1;border-radius:16px;background:#fff}
      .rn-card h2{display:flex;align-items:center;gap:8px;font-size:15px;margin:0 0 10px}
      .rn-card ul{padding-left:18px;margin:0;color:#33475b;font-size:13px;line-height:1.6}.rn-card p{font-size:13px;color:#33475b;line-height:1.6;margin:0}
      .rn-foot{margin-top:18px;color:#6c7d90;font-size:12px}
    `}</style>
  </main>;
}
