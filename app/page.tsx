"use client";

import React, { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight, Barcode, Building2, Camera, CheckCircle2, ChevronDown,
  Globe2, Layers3, LockKeyhole, MapPin, Menu, Search, ShieldCheck,
  Smartphone, Users, Video, X, AlertTriangle, ScanLine
} from "lucide-react";
import SimTraceLogo from "../components/SimTraceLogo";
import { isValidImei } from "../lib/imei-validation";
import { SiteConfigProvider, useSiteConfig } from "../components/SiteConfigContext";
import { useAuth } from "../lib/auth";
import "./homepage.css";

type BarcodeDetection = { rawValue?: string };
type BarcodeDetectorInstance = { detect: (source: HTMLVideoElement) => Promise<BarcodeDetection[]> };
type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => BarcodeDetectorInstance;

declare global {
  interface Window { BarcodeDetector?: BarcodeDetectorConstructor; }
}

const quickActions = [
  { title: "My Devices", detail: "Register, view and manage your devices", href: "/devices", icon: Smartphone, tone: "blue" },
  { title: "Find a Device", detail: "Locate and secure a lost device", href: "/location", icon: MapPin, tone: "cyan" },
  { title: "Report Loss or Theft", detail: "Create a verified report and start recovery", href: "/report", icon: AlertTriangle, tone: "red" },
  { title: "Check Device", detail: "Review device identity and available records", href: "/imei", icon: Search, tone: "blue" },
  { title: "People & Family", detail: "Manage trusted people and shared devices", href: "/guardian", icon: Users, tone: "blue" },
];

function HomePageContent() {
  const { config } = useSiteConfig();
  const { user } = useAuth();
  const brand = config.brandName || "SIMTRACE";
  const [imei, setImei] = useState("");
  const [imeiError, setImeiError] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraHint, setCameraHint] = useState("Align the device barcode inside the frame.");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationRef = useRef<number | null>(null);
  const detectorRef = useRef<BarcodeDetectorInstance | null>(null);
  const scanningRef = useRef(false);
  const cameraRequestRef = useRef(false);

  function submitImei(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = imei.replace(/\D/g, "");
    if (!isValidImei(clean)) {
      setImeiError("Enter a valid 15-digit IMEI. The number must pass the IMEI checksum. Dial *#06# on your device to find it.");
      return;
    }
    setImeiError("");
    window.location.href = `/imei?q=${encodeURIComponent(clean)}`;
  }

  function stopCamera() {
    cameraRequestRef.current = false;
    scanningRef.current = false;
    if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    animationRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    detectorRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  function closeCamera() {
    stopCamera();
    setCameraOpen(false);
  }

  async function openCamera() {
    cameraRequestRef.current = true;
    setCameraError("");
    setCameraHint("Align the device barcode inside the frame.");
    setCameraOpen(true);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is not available in this browser or connection. Enter the IMEI manually instead.");
      return;
    }
    const BarcodeDetectorApi = window.BarcodeDetector;
    if (!BarcodeDetectorApi) {
      setCameraError("This browser does not support built-in barcode detection. Use a supported mobile browser or enter the IMEI manually.");
      return;
    }
    try {
      const detector = new BarcodeDetectorApi({ formats: ["code_128", "code_39", "ean_13", "ean_8", "itf", "qr_code"] });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      if (!cameraRequestRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      detectorRef.current = detector;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      scanningRef.current = true;
      const scanFrame = async () => {
        if (!scanningRef.current || !videoRef.current || !detectorRef.current) return;
        try {
          const detections = await detectorRef.current.detect(videoRef.current);
          const candidate = detections.map(item => (item.rawValue || "").replace(/\D/g, "")).find(value => value.length === 15);
          if (candidate) {
            if (isValidImei(candidate)) {
              setImei(candidate);
              setImeiError("");
              closeCamera();
              return;
            }
            setCameraHint("Barcode found, but it is not a valid 15-digit IMEI. Keep scanning or enter it manually.");
          }
        } catch {
          setCameraHint("Keep the barcode centred and hold the camera steady.");
        }
        if (scanningRef.current) animationRef.current = requestAnimationFrame(() => { void scanFrame(); });
      };
      animationRef.current = requestAnimationFrame(() => { void scanFrame(); });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      setCameraError(name === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access in your browser settings or enter the IMEI manually."
        : "The camera could not be started. Check that it is available and not being used by another app.");
      stopCamera();
    }
  }

  useEffect(() => () => stopCamera(), []);

  useEffect(() => {
    if (!cameraOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeCamera();
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [cameraOpen]);

  return (
    <div className="st-home">
      <header className="st-header">
        <Link href="/" className="st-brand" aria-label="SIMTRACE home">
          <span className="st-brand-symbol"><SimTraceLogo size={47} showText={false} /></span>
          <span className="st-brand-copy"><strong>SIM<span>TRACE</span><sup>®</sup></strong><small>CONNECT · PROTECT · RECOVER</small></span>
        </Link>
        <span className="st-header-divider" aria-hidden="true" />
        <nav className={`st-nav ${mobileMenu ? "is-open" : ""}`} aria-label="Main navigation">
          <Link className="active" href="/"> <span className="nav-home-icon">⌂</span> Home</Link>
          <Link href="/devices"><Smartphone size={17}/> My Devices</Link>
          <Link href="/location"><MapPin size={18}/> Find Device</Link>
          <Link href="/report"><AlertTriangle size={17}/> Report</Link>
          <Link href="/imei"><ScanLine size={18}/> IMEI Scanner</Link>
          <Link href="/imei"><Search size={17}/> Check Device</Link>
        </nav>
        <div className="st-header-actions">
          <span className="st-global"><Globe2 size={18}/> Global <ChevronDown size={14}/></span>
          {user ? <Link className="st-signin" href="/dashboard">Workspace</Link> : <Link className="st-signin" href="/login">Sign in</Link>}
          <Link className="st-create" href={user ? "/dashboard" : "/register"}>{user ? "Open workspace" : "Create account"}</Link>
        </div>
        <button className="st-menu-toggle" onClick={() => setMobileMenu(value => !value)} aria-label="Toggle navigation" aria-expanded={mobileMenu}>{mobileMenu ? <X/> : <Menu/>}</button>
      </header>

      <main className="st-main">
        <section className="st-hero">
          <div className="st-hero-copy">
            <div className="st-eyebrow"><span className="st-live-dot"/> GLOBAL DEVICE SECURITY SYSTEM</div>
            <h1>Secure, Track and Protect<br/>Your <em>Mobile Devices</em></h1>
            <p>A global system to register devices, scan IMEI, locate lost or stolen devices and coordinate authorised recovery.</p>
            <div className="st-hero-actions">
              <Link href={user ? "/devices" : "/register"} className="st-primary"><ShieldCheck size={20}/> Secure My Device <ArrowRight size={17}/></Link>
              <Link href="/trust-center" className="st-secondary"><span className="st-play">▶</span> How It Works</Link>
            </div>
            <div className="st-hero-proof">
              <span><LockKeyhole size={17}/> Device Protection</span><i/>
              <span><Globe2 size={18}/> Global Coverage</span><i/>
              <span><ShieldCheck size={18}/> Authorised Recovery</span>
            </div>
          </div>
          <div className="st-hero-visual" aria-hidden="true">
            <div className="st-globe"><div className="st-globe-grid"/><div className="st-globe-meridian"/><span className="st-pin pin-one"/><span className="st-pin pin-two"/><span className="st-pin pin-three"/><span className="st-pin pin-four"/><span className="st-orbit orbit-one"/><span className="st-orbit orbit-two"/></div>
            <div className="st-phone"><div className="st-phone-camera"/><div className="st-phone-screen"><SimTraceLogo size={72} showText={false}/><b>SIMTRACE</b><small>CONNECT · PROTECT · RECOVER</small><span className="st-phone-line"/><span className="st-phone-line short"/></div></div>
            <div className="st-visual-caption"><span className="st-caption-icon"><LockKeyhole size={18}/></span><span><b>One connected security system</b><small>Devices · Identity · Recovery</small></span></div>
          </div>
        </section>

        <section className="st-scanner" aria-label="IMEI scanner">
          <div className="st-scanner-intro"><span className="st-scanner-icon"><Barcode size={52}/></span><span><strong>IMEI Scanner</strong><small>Check a device against available SIMTRACE records.</small></span></div>
          <form className="st-scanner-form" onSubmit={submitImei}>
            <label className="st-imei-input"><Barcode size={22}/><input aria-label="Enter 15-digit IMEI" inputMode="numeric" autoComplete="off" maxLength={15} value={imei} onChange={event => { setImei(event.target.value.replace(/\D/g, "").slice(0, 17)); setImeiError(""); }} placeholder="Enter IMEI (e.g. 356938035643809)"/><span>15 digits</span></label>
            <button type="submit" className="st-scan-button"><Search size={20}/> Scan IMEI</button>
            <button type="button" className="st-camera-button" onClick={() => void openCamera()}><Camera size={20}/> Scan with Camera</button>
          </form>
          {imeiError && <p className="st-imei-error" role="alert">{imeiError}</p>}
          <p className="st-scanner-note">IMEI format and checksum are validated first. Device-status results require sign-in and an available SIMTRACE record.</p>
        </section>

        <section className="st-quick-actions" aria-label="Quick access">
          {quickActions.map(({ title, detail, href, icon: Icon, tone }) => <Link href={href} key={href} className="st-action-card">
            <span className={`st-action-icon ${tone}`}><Icon size={37} strokeWidth={2.05}/></span><span className="st-action-copy"><strong>{title}</strong><small>{detail}</small></span><ArrowRight className="st-action-arrow" size={20}/>
          </Link>)}
        </section>

        <section className="st-institution-row">
          <Link href="/institutional" className="st-institution-item"><span className="st-institution-icon"><Building2 size={43}/></span><span><b>Organisation Access</b><small>Telecom, insurance and other authorised institutions</small></span><ArrowRight size={22}/></Link>
          <div className="st-institution-divider"/>
          <Link href="/recovery" className="st-institution-item"><span className="st-institution-icon shield"><ShieldCheck size={46}/></span><span><b>Authorised Recovery</b><small>Coordinated, secure and compliant device recovery</small></span><ArrowRight size={22}/></Link>
        </section>

        <section className="st-assurance-strip" aria-label="Platform principles">
          <div><LockKeyhole/><span><b>Device Protection</b><small>Keep your devices secure</small></span></div>
          <div><Globe2/><span><b>Global Coverage</b><small>Designed for use across countries</small></span></div>
          <div><CheckCircle2/><span><b>Verified Processes</b><small>Evidence-led and audit-ready</small></span></div>
          <div><Layers3/><span><b>Role-Based Access</b><small>For individuals and authorised organisations</small></span></div>
        </section>
      </main>
      <footer className="st-footer"><span>© {new Date().getFullYear()} {brand} · Global Device Security System</span><span><Link href="/trust-center">Privacy & Trust</Link><Link href="/docs">Help</Link><Link href="/status">System Status</Link></span></footer>

      {cameraOpen && <div className="st-camera-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) closeCamera(); }}>
        <section className="st-camera-dialog" role="dialog" aria-modal="true" aria-labelledby="st-camera-title">
          <div className="st-camera-heading"><div><span className="st-camera-heading-icon"><Video size={20}/></span><span><strong id="st-camera-title">Scan IMEI with camera</strong><small>Camera scanning happens on this device.</small></span></div><button type="button" onClick={closeCamera} aria-label="Close camera scanner"><X/></button></div>
          <div className="st-camera-view"><video ref={videoRef} playsInline muted/><div className="st-scan-frame"><i/><i/><i/><i/></div>{cameraError && <div className="st-camera-message" role="alert">{cameraError}</div>}</div>
          <p className="st-camera-hint" role="status">{cameraError || cameraHint}</p>
          <div className="st-camera-actions"><button type="button" className="st-camera-cancel" onClick={closeCamera}>Cancel</button><button type="button" className="st-camera-manual" onClick={closeCamera}>Enter manually</button></div>
        </section>
      </div>}
    </div>
  );
}

export default function HomePage() {
  return <SiteConfigProvider><HomePageContent /></SiteConfigProvider>;
}
