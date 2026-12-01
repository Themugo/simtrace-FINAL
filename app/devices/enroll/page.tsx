"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "../../../lib/auth";
import PersonalAccountNav from "../../../components/PersonalAccountNav";
import EnrollmentStatusView from "../../../components/enrollment/EnrollmentStatusView";
import { currentIdentity, enrollmentApi, enrollThisBrowser, imeiFormatHint, type EnrollmentStatus } from "../../../lib/enrollment/api";
import { webInstallationSupport, type StoredIdentity } from "../../../lib/enrollment/installationIdentity";
import "../enrollment.css";

const WEB_APP_VERSION = "1.0.0";
const STEPS = ["Account", "This device", "Installation key", "Integrity", "Device details", "IMEI", "Permissions", "Result"] as const;

type CapabilityItem = { capability: string; platformSupport: string; permissionState: string; consentState?: string; availabilityReason?: string };

function browserDescription(): { manufacturer: string; model: string; osVersion?: string } {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : /Mac OS X/i.test(ua) ? "macOS" : /Windows/i.test(ua) ? "Windows" : /Linux/i.test(ua) ? "Linux" : "Unknown OS";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return { manufacturer: browser, model: `${browser} on ${os}` };
}

async function permissionState(name: string): Promise<string> {
  try {
    const result = await (navigator as any).permissions?.query({ name });
    if (!result) return "not_requested";
    return result.state === "granted" ? "granted" : result.state === "denied" ? "denied" : "not_requested";
  } catch { return "not_requested"; }
}

/** Reports what the browser actually exposes. Unsupported capabilities are declared as such. */
async function collectCapabilities(): Promise<CapabilityItem[]> {
  const hasCamera = !!navigator.mediaDevices?.getUserMedia;
  const hasNotifications = typeof Notification !== "undefined";
  const hasGeo = !!navigator.geolocation;
  const hasBluetooth = !!(navigator as any).bluetooth;
  return [
    { capability: "camera", platformSupport: hasCamera ? "supported" : "unsupported", permissionState: hasCamera ? await permissionState("camera") : "not_requested" },
    { capability: "notifications", platformSupport: hasNotifications ? "supported" : "unsupported", permissionState: hasNotifications ? (Notification.permission === "default" ? "not_requested" : Notification.permission) : "not_requested" },
    { capability: "location_foreground", platformSupport: hasGeo ? "supported" : "unsupported", permissionState: hasGeo ? await permissionState("geolocation") : "not_requested" },
    { capability: "location_background", platformSupport: "unsupported", permissionState: "not_requested", availabilityReason: "Browsers cannot run background location" },
    { capability: "bluetooth", platformSupport: hasBluetooth ? "supported" : "restricted_by_platform", permissionState: "not_requested", availabilityReason: hasBluetooth ? undefined : "Web Bluetooth is not available in this browser" },
    { capability: "microphone", platformSupport: navigator.mediaDevices?.getUserMedia ? "supported" : "unsupported", permissionState: "not_requested", availabilityReason: "Optional. Never required for enrollment." },
    { capability: "local_network", platformSupport: "unsupported", permissionState: "not_requested" },
  ];
}

export default function EnrollDevicePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [identity, setIdentity] = useState<StoredIdentity | null>(null);
  const [status, setStatus] = useState<EnrollmentStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [details, setDetails] = useState({ make: "", model: "", deviceName: "" });
  const [imei, setImei] = useState("");
  const [captureMethod, setCaptureMethod] = useState<"manual_entry" | "camera_barcode">("manual_entry");
  const [notice, setNotice] = useState("");
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const support = typeof window === "undefined" ? { supported: false } : webInstallationSupport();
  const barcodeSupported = typeof window !== "undefined" && "BarcodeDetector" in window;

  useEffect(() => {
    if (!loading && !user) router.push("/login");
    if (user) void currentIdentity(user.id).then(async (existing) => {
      if (existing?.installationId) {
        setIdentity(existing);
        try { setStatus(await enrollmentApi.status(existing.installationId)); setStep(3); } catch { /* not yet enrolled on server */ }
      } else setStep(1);
    });
  }, [user, loading]);

  useEffect(() => () => { streamRef.current?.getTracks().forEach((t) => t.stop()); }, []);

  async function run<T>(action: () => Promise<T>): Promise<T | undefined> {
    setBusy(true); setError("");
    try { return await action(); } catch (e: any) { setError(e?.message || "Something went wrong."); return undefined; } finally { setBusy(false); }
  }

  async function registerInstallation() {
    if (!user) return;
    const result = await run(() => enrollThisBrowser(user.id, { appVersion: WEB_APP_VERSION, ...browserDescription() }));
    if (result) { setIdentity(result.identity); setStatus(result.status); setStep(3); }
  }

  async function captureImei() {
    if (!identity) return;
    const result = await run(() => enrollmentApi.captureIdentifier(identity, {
      identifierType: "imei1", value: imei, captureMethod, make: details.make || undefined, model: details.model || undefined, deviceName: details.deviceName || undefined,
    }));
    if (result) { setStatus(result.status); setNotice(result.notice); setStep(6); }
  }

  async function startScan() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      setScanning(true);
      requestAnimationFrame(async () => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const detector = new (window as any).BarcodeDetector({ formats: ["code_128", "ean_13", "qr_code", "data_matrix"] });
        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return;
          const codes = await detector.detect(videoRef.current).catch(() => []);
          const match = codes.map((c: any) => String(c.rawValue).replace(/\D/g, "")).find((v: string) => v.length === 15);
          if (match) { setImei(match); setCaptureMethod("camera_barcode"); stopScan(); return; }
          requestAnimationFrame(tick);
        };
        tick();
      });
    } catch {
      setError("Camera permission was not granted. You can enter the IMEI manually instead.");
    }
  }

  function stopScan() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  }

  async function requestNotifications() {
    if (typeof Notification === "undefined") return;
    await Notification.requestPermission();
    await reportCapabilities();
  }

  async function requestLocation() {
    await new Promise<void>((resolve) => navigator.geolocation.getCurrentPosition(() => resolve(), () => resolve(), { timeout: 10000 }));
    await reportCapabilities();
  }

  async function reportCapabilities() {
    if (!identity) return;
    const items = await collectCapabilities();
    await run(() => enrollmentApi.reportCapabilities(identity, items));
    if (identity.installationId) setStatus(await enrollmentApi.status(identity.installationId));
  }

  async function finish() {
    if (!identity) return;
    await reportCapabilities();
    const result = await run(() => enrollmentApi.complete(identity));
    if (result) { setStatus(result); setStep(7); }
  }

  const hint = imeiFormatHint(imei);

  return <div className="simtrace-enrollment">
    <PersonalAccountNav />
    <header className="en-hero">
      <span className="en-kicker">Device enrollment · consumer</span>
      <h1>Enroll this device with SIMTRACE</h1>
      <p>Each step records verifiable evidence. Your protection level is computed by the SIMTRACE server — nothing on this page can raise it by itself.</p>
    </header>

    <ol className="en-steps" aria-label="Enrollment progress">
      {STEPS.map((label, index) => <li key={label} className={index === step ? "is-current" : index < step ? "is-done" : ""} aria-current={index === step ? "step" : undefined}>{index + 1}. {label}</li>)}
    </ol>

    {error && <div className="en-notice danger" role="alert">{error}</div>}

    {step <= 1 && <section className="en-card">
      <h2>1–2. Account and device</h2>
      <p>Signed in as <strong>{user?.email || user?.phone || user?.name}</strong>. Signing in proves your account, not the device.</p>
      <p>This browser: {typeof navigator !== "undefined" ? browserDescription().model : ""}.</p>
      {!support.supported && <div className="en-notice warn">{(support as any).reason} You can still register a device manually from <Link href="/devices">My Devices</Link>.</div>}
      <div className="en-notice">Web browsers cannot read your phone's IMEI, serial number or hardware identifiers, and cannot provide platform attestation. For the strongest protection (L2–L3), enroll from the SIMTRACE Android or iOS app.</div>
      <div className="en-row"><button className="en-btn" disabled={!support.supported || busy} onClick={() => setStep(2)}>Continue</button></div>
    </section>}

    {step === 2 && <section className="en-card">
      <h2>3. Installation key</h2>
      <p>SIMTRACE will create a signing key inside this browser. The private key is marked non-exportable and never leaves this browser; only the public key is sent to SIMTRACE.</p>
      <div className="en-row"><button className="en-btn" disabled={busy} onClick={registerInstallation}>{busy ? "Registering…" : "Create installation key"}</button></div>
    </section>}

    {step === 3 && status && <section className="en-card">
      <h2>4. Platform integrity</h2>
      <p><strong>Not available in web browsers.</strong> Platform attestation (Google Play Integrity, Apple App Attest) only exists inside the native apps. This browser installation will remain at L1 at most, and the dashboard will show that honestly.</p>
      <div className="en-row"><button className="en-btn" onClick={() => setStep(4)}>Continue</button></div>
    </section>}

    {step === 4 && <section className="en-card">
      <h2>5. Device details</h2>
      <p>Optional descriptive details for the device you are protecting. These help you recognise it and are not used as identity evidence.</p>
      <div className="en-field"><label htmlFor="en-make">Manufacturer</label><input id="en-make" value={details.make} maxLength={100} onChange={(e) => setDetails({ ...details, make: e.target.value })} /></div>
      <div className="en-field"><label htmlFor="en-model">Model</label><input id="en-model" value={details.model} maxLength={120} onChange={(e) => setDetails({ ...details, model: e.target.value })} /></div>
      <div className="en-field"><label htmlFor="en-name">Name</label><input id="en-name" value={details.deviceName} maxLength={120} onChange={(e) => setDetails({ ...details, deviceName: e.target.value })} placeholder="e.g. My work phone" /></div>
      <div className="en-row"><button className="en-btn" onClick={() => setStep(5)}>Continue</button><button className="en-btn secondary" onClick={() => setStep(6)}>Skip IMEI for now</button></div>
    </section>}

    {step === 5 && <section className="en-card">
      <h2>6. IMEI</h2>
      <p>Dial <span className="en-mono">*#06#</span> on the phone, or check the box label or Settings → About. Enter the 15-digit IMEI or scan its barcode.</p>
      <div className="en-field">
        <label htmlFor="en-imei">IMEI (15 digits)</label>
        <input id="en-imei" inputMode="numeric" autoComplete="off" value={imei} maxLength={20} onChange={(e) => { setImei(e.target.value); setCaptureMethod("manual_entry"); }} aria-describedby="en-imei-hint" />
        <span id="en-imei-hint" className="en-muted" style={{ color: imei && !hint.ok ? "#E5A52B" : undefined }}>{imei ? hint.message : "Validated on the server. A valid format is not proof the IMEI is genuine."}</span>
      </div>
      {barcodeSupported && !scanning && <button className="en-btn secondary" onClick={startScan}>Scan barcode with camera</button>}
      {scanning && <><video ref={videoRef} className="en-video" muted playsInline aria-label="Camera preview for barcode scanning" /><div className="en-row" style={{ marginTop: 8 }}><button className="en-btn secondary" onClick={stopScan}>Stop camera</button></div></>}
      <div className="en-row" style={{ marginTop: 12 }}><button className="en-btn" disabled={!hint.ok || busy} onClick={captureImei}>{busy ? "Recording…" : "Record IMEI"}</button></div>
    </section>}

    {step === 6 && <section className="en-card">
      <h2>7. Permissions (only what you choose)</h2>
      {notice && <div className="en-notice">{notice}</div>}
      <p>SIMTRACE asks for permissions only when a feature needs them. None of these are required to finish enrollment. The microphone is never requested here.</p>
      <div className="en-row">
        <button className="en-btn secondary" onClick={requestNotifications}>Allow security notifications</button>
        <button className="en-btn secondary" onClick={requestLocation}>Allow location while using SIMTRACE</button>
      </div>
      <div className="en-row" style={{ marginTop: 12 }}><button className="en-btn" disabled={busy} onClick={finish}>{busy ? "Finishing…" : "Finish enrollment"}</button></div>
    </section>}

    {step === 7 && status && <section className="en-card" style={{ marginBottom: 14 }}>
      <h2>8. Enrollment result</h2>
      <p>Enrollment {status.enrollment?.status === "completed" ? "completed" : "recorded"} at level <strong>{status.level}</strong>. {status.outstanding.length > 0 ? "Some requirements remain outstanding — see below." : ""}</p>
      <div className="en-row"><Link className="en-btn" href="/devices/security">Open device security dashboard</Link></div>
    </section>}

    {status && step >= 3 && <EnrollmentStatusView status={status} />}
  </div>;
}
