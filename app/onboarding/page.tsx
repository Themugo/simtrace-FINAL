"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Smartphone,
  Users,
  Key,
  CheckCircle2,
  Radio,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Cpu,
  Shield,
  HelpCircle,
  AlertTriangle,
} from "lucide-react";
import SimTraceLogo from "../../components/SimTraceLogo";
import { useAuth } from "../../lib/auth";
import { api } from "../../lib/api";
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Badge,
  Alert,
  Input,
  Select,
} from "../../components/ui";

// The 6 Mandatory Steps
const STEPS = [
  { id: 1, key: "identity", title: "Identity", subtitle: "Verified account", icon: ShieldCheck, color: "#38bdf8" },
  { id: 2, key: "device", title: "Device", subtitle: "Registration", icon: Smartphone, color: "#19C8F5" },
  { id: 3, key: "guardian", title: "Family", subtitle: "Invitation", icon: Users, color: "#087BFF" },
  { id: 4, key: "recovery", title: "Recovery", subtitle: "Ownership first", icon: Key, color: "#fb7185" },
  { id: 5, key: "permissions", title: "Permissions", subtitle: "Just in time", icon: Radio, color: "#fbbf24" },
  { id: 6, key: "success", title: "Summary", subtitle: "Setup status", icon: CheckCircle2, color: "#10b981" },
];

export default function OnboardingPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [step, setStep] = useState<number>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toastMsg, setToastMsg] = useState("");
  const [showImeiHelpModal, setShowImeiHelpModal] = useState(false);

  // STEP 2: DEVICE STATE
  const [device, setDevice] = useState({
    imei: "",
    brand: "",
    model: "",
    bound: false,
    deviceId: "",
  });



  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3500);
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    setStep((current) => current === 1 ? 2 : current);
  }, [authLoading, user, router]);

  // IMEI Validator helper
  const isImeiValid = (val: string) => {
    const clean = val.replace(/\D/g, "");
    return clean.length >= 15 && clean.length <= 17;
  };

  // ── STEP 2 SUBMIT: DEVICE ────────────────────────────────────────────────────────────
  const handleDeviceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const cleanImei = device.imei.replace(/\D/g, "");
    if (cleanImei.length < 15 || cleanImei.length > 17) {
      setError("Enter a valid 15–17 digit device identifier. Ownership verification is a separate step.");
      return;
    }

    setLoading(true);
    try {
      const registered = await api.registerDevice({
        imei: cleanImei,
        make: device.brand || undefined,
        model: device.model || undefined,
        category: "phone",
        deviceName: [device.brand, device.model].filter(Boolean).join(" ") || "My device",
      });
      setDevice((p) => ({ ...p, bound: true, deviceId: String(registered.id || registered._id || "") }));
      showToast("Device registration submitted. Ownership verification is still pending.");
      setStep(3);
    } catch (err: any) {
      setError(err.message || "Device registration failed. No device was registered.");
    } finally {
      setLoading(false);
    }
  };

  // Family invitations require a registered invitee account, explicit acceptance
  // and any required safeguarding review. Nothing is activated in this wizard.
  const handleGuardianSubmit = () => {
    showToast("Family safety can be configured later through a registered-account invitation.");
    setStep(4);
  };

  // Recovery cases are available after device ownership is verified. This wizard
  // does not collect or store a local recovery PIN or promise carrier/police actions.
  const handleRecoverySubmit = () => {
    showToast("Recovery workflows become available after device ownership verification.");
    setStep(5);
  };

  // OS permissions are requested only when the user starts a feature that needs
  // them. This web wizard cannot grant native permissions or authorize tracking.
  const handlePermissionsSubmit = () => {
    showToast("Optional permissions have not been granted. Each feature will request its own permission and consent.");
    setStep(6);
  };

  // ── STEP 6: FINISH ONBOARDING ────────────────────────────────────────────────────────
  const handleFinish = () => {
    showToast("Setup summary complete. Device ownership verification and optional feature setup remain pending.");
    setTimeout(() => {
      router.push("/devices");
    }, 1000);
  };

  if (authLoading) return <div className="min-h-[50vh] flex items-center justify-center text-slate-300">Loading account…</div>;
  if (!user) return null;

  return (
    <div className="min-h-[calc(100vh-80px)] py-8 px-4 sm:px-6 max-w-4xl mx-auto space-y-8 selection:bg-sky-500/30 selection:text-sky-200">
      
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed top-5 right-5 z-50 bg-slate-900 border border-sky-500 text-white px-5 py-3 rounded-2xl shadow-2xl font-mono text-xs flex items-center gap-2 animate-bounce">
          <Sparkles className="w-4 h-4 text-sky-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="text-center space-y-3">
        <div className="inline-flex items-center justify-center p-2.5 bg-slate-950/80 rounded-3xl border border-slate-800 shadow-xl">
          <SimTraceLogo size={48} showText={false} />
        </div>
        <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
          SIMTRACE<sup className="text-xs text-sky-400 font-mono">™</sup> Interactive Security Setup
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto leading-relaxed">
          Complete account and device setup. Family safety, recovery and optional permissions remain separate workflows and require the appropriate verification and authorization.
        </p>
      </div>

      {/* ── 6-STEP PROGRESS STEPPER BAR ───────────────────────────────────────────── */}
      <nav aria-label="Security Setup Progress" className="p-2 bg-slate-900/90 border border-slate-800 rounded-3xl shadow-xl backdrop-blur-xl">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {STEPS.map((s) => {
            const IconComp = s.icon;
            const isActive = step === s.id;
            const isCompleted = step > s.id;

            return (
              <button
                key={s.id}
                type="button"
                onClick={() => isCompleted && setStep(s.id)}
                disabled={!isCompleted && !isActive}
                className={`p-2.5 rounded-2xl text-left transition-all duration-200 flex flex-col justify-between space-y-1 relative overflow-hidden ${
                  isActive
                    ? "bg-slate-950 border border-white/40 shadow-xl scale-[1.02]"
                    : isCompleted
                    ? "bg-slate-950/60 border border-emerald-500/30 hover:border-emerald-400/60 cursor-pointer"
                    : "bg-slate-950/20 border border-slate-800/60 opacity-50 cursor-not-allowed"
                }`}
              >
                {isActive && (
                  <div
                    className="absolute top-0 left-0 right-0 h-1 transition-all"
                    style={{ backgroundColor: s.color }}
                  />
                )}

                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className={isCompleted ? "text-emerald-400 font-bold" : isActive ? "text-sky-300 font-bold" : "text-slate-500"}>
                    0{s.id}
                  </span>
                  {isCompleted ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <IconComp className="w-3.5 h-3.5" style={{ color: isActive ? s.color : "#64748b" }} />
                  )}
                </div>

                <div>
                  <div className={`text-xs font-bold leading-tight ${isActive ? "text-white" : isCompleted ? "text-slate-200" : "text-slate-400"}`}>
                    {s.title}
                  </div>
                  <div className="text-[9px] font-mono text-slate-500 truncate hidden sm:block">
                    {s.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Error Alert */}
      {error && (
        <Alert
          variant="error"
          title="Security Checkpoint Warning"
          description={error}
          onDismiss={() => setError("")}
        />
      )}

      {/* ── STEP 1: IDENTITY ──────────────────────────────────────────────────────── */}
      {step === 1 && (
        <Card variant="glass" className="space-y-5">
          <CardHeader>
            <Badge variant="warn">CHECKPOINT 01 / 06 • ACCOUNT VERIFICATION</Badge>
            <CardTitle className="text-xl text-white">Verify Your SIMTRACE Account First</CardTitle>
            <CardDescription>Account creation and OTP verification are handled by the dedicated registration and login flows. This setup page does not generate or simulate verification codes.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" onClick={() => router.push("/register")}>Go to Account Registration</Button>
          </CardContent>
        </Card>
      )}

      {/* ── STEP 2: DEVICE ────────────────────────────────────────────────────────── */}
      {step === 2 && (
        <Card variant="glass" className="space-y-6">
          <CardHeader>
            <div className="flex items-center justify-between">
              <Badge variant="warn" icon={<Smartphone className="w-3.5 h-3.5" />}>
                CHECKPOINT 02 / 06 • DEVICE REGISTRATION
              </Badge>
              <button
                type="button"
                onClick={() => setShowImeiHelpModal(true)}
                className="text-xs font-mono text-sky-400 hover:underline flex items-center gap-1"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                How to find IMEI?
              </button>
            </div>
            <CardTitle className="text-xl sm:text-2xl text-white pt-1">
              Register a Primary Device
            </CardTitle>
            <CardDescription>
              Submit a device identifier and available details. Registration creates a pending record; ownership verification is separate. SIMTRACE does not automatically read protected hardware identifiers or register devices with carrier/CEIR systems.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleDeviceSubmit} className="space-y-5">
              {/* IMEI Input with Live Validator */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-mono text-slate-300 font-bold">
                    Primary Device Identifier (15–17 digits) *
                  </label>
                  {device.imei && (
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                        isImeiValid(device.imei)
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                          : "bg-rose-500/10 text-rose-400 border border-rose-500/30"
                      }`}
                    >
                      {isImeiValid(device.imei) ? "✓ Valid 15–17 Digit Format" : `${device.imei.replace(/\D/g, "").length}/17 Digits`}
                    </span>
                  )}
                </div>

                <div className="relative">
                  <input
                    type="text"
                    maxLength={17}
                    placeholder="Enter your own device identifier"
                    value={device.imei}
                    onChange={(e) => setDevice({ ...device, imei: e.target.value })}
                    className="w-full p-3.5 bg-slate-950 border border-slate-800 rounded-xl text-base font-mono font-bold text-white outline-none focus:border-emerald-500 tracking-wider"
                    required
                  />

                </div>
              </div>

              {/* Hardware Attributes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                  label="Manufacturer / Brand"
                  value={device.brand}
                  onChange={(e) => setDevice({ ...device, brand: e.target.value })}
                  options={[
                    { value: "Apple", label: "Apple iPhone / iPad" },
                    { value: "Samsung", label: "Samsung Galaxy" },
                    { value: "Google Pixel", label: "Google Pixel" },
                    { value: "Xiaomi", label: "Xiaomi / Redmi / Poco" },
                    { value: "Transsion", label: "Tecno / Infinix / Itel" },
                    { value: "Oppo", label: "Oppo / Vivo / OnePlus" },
                    { value: "Other", label: "Other OEM Hardware" },
                  ]}
                />

                <Input
                  label="Specific Model Designation"
                  placeholder="iPhone 15 Pro Max / S24 Ultra"
                  value={device.model}
                  onChange={(e) => setDevice({ ...device, model: e.target.value })}
                />
              </div>



              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-slate-300">
                  <Cpu className="w-4 h-4 text-emerald-400" />
                  <span>Device registration reference</span>
                </div>
                <span className="font-mono text-emerald-400 font-bold text-[11px]">
                  {device.deviceId ? device.deviceId.slice(-8).toUpperCase() : "Not registered yet"}
                </span>
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button type="button" variant="ghost" onClick={() => setStep(1)}>
                  <ArrowLeft className="w-4 h-4 mr-1" /> Back
                </Button>
                <Button type="submit" variant="module" module="operations" isLoading={loading}>
                  Submit Device Registration →
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* ── STEP 3: FAMILY SAFETY ─────────────────────────────────────────────────── */}
      {step === 3 && (
        <Card variant="glass" className="space-y-6">
          <CardHeader>
            <Badge variant="purple" icon={<Users className="w-3.5 h-3.5" />}>CHECKPOINT 03 / 06 • FAMILY SAFETY</Badge>
            <CardTitle className="text-xl sm:text-2xl text-white pt-1">Set Up Family Safety When Ready</CardTitle>
            <CardDescription>
              Family relationships are created through registered-account invitations, explicit acceptance, scoped consent and safeguarding review where required. No guardian is activated by entering a phone number here.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="p-4 bg-slate-950 border border-purple-500/30 rounded-2xl text-sm text-slate-300">
              After your family member creates and verifies a SIMTRACE account, open Family Safety to create a family and send an invitation. The invited person must review the purpose and permissions and accept before any relationship can become active.
            </div>
            <div className="flex items-center justify-between pt-2">
              <Button type="button" variant="ghost" onClick={() => setStep(2)}><ArrowLeft className="w-4 h-4 mr-1" /> Back</Button>
              <Button type="button" variant="module" module="police" onClick={handleGuardianSubmit}>Continue →</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── STEP 4: RECOVERY ──────────────────────────────────────────────────────── */}
      {step === 4 && (
        <Card variant="glass" className="space-y-6">
          <CardHeader>
            <Badge variant="danger" icon={<Key className="w-3.5 h-3.5" />}>CHECKPOINT 04 / 06 • RECOVERY</Badge>
            <CardTitle className="text-xl sm:text-2xl text-white pt-1">Understand Device Recovery</CardTitle>
            <CardDescription>
              Lost-device reporting and recovery actions are available only for a registered device with verified ownership. SIMTRACE does not store an emergency override PIN or automatically dispatch police or carrier blacklist requests from this wizard.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="p-4 bg-slate-950 border border-rose-500/30 rounded-2xl text-sm text-slate-300">
              Complete the ownership-verification process for your device first. If the device is lost, submit a report through the recovery workflow; any external carrier or law-enforcement action requires the relevant provider capability and legal authority.
            </div>
            <div className="flex items-center justify-between pt-2">
              <Button type="button" variant="ghost" onClick={() => setStep(3)}><ArrowLeft className="w-4 h-4 mr-1" /> Back</Button>
              <Button type="button" variant="danger" onClick={handleRecoverySubmit}>Continue →</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── STEP 5: PERMISSIONS ───────────────────────────────────────────────────── */}
      {step === 5 && (
        <Card variant="glass" className="space-y-6">
          <CardHeader>
            <Badge variant="warn" icon={<Radio className="w-3.5 h-3.5" />}>CHECKPOINT 05 / 06 • PRIVACY & PERMISSIONS</Badge>
            <CardTitle className="text-xl sm:text-2xl text-white pt-1">Permissions Stay Under Your Control</CardTitle>
            <CardDescription>
              This page does not grant browser or mobile permissions. Each supported feature requests only the permission it needs when you choose to use it.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl text-sm text-slate-300">
              <strong className="text-white">Location:</strong> tracking requires a valid purpose, explicit consent, scope and expiry. It is not enabled by default.
            </div>
            <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl text-sm text-slate-300">
              <strong className="text-white">Evidence:</strong> capture or select evidence in a visible, user-initiated flow. Silent background camera capture is not supported.
            </div>
            <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl text-sm text-slate-300">
              <strong className="text-white">Notifications:</strong> operating-system permission is requested when you enable push notifications. Provider acceptance is not handset delivery.
            </div>
            <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl text-sm text-slate-300">
              <strong className="text-white">Carrier data:</strong> SIMTRACE does not claim direct access to private carrier tower, call, SMS or subscriber-location records.
            </div>
            <div className="flex items-center justify-between pt-2">
              <Button type="button" variant="ghost" onClick={() => setStep(4)}><ArrowLeft className="w-4 h-4 mr-1" /> Back</Button>
              <Button type="button" variant="module" module="guardian" onClick={handlePermissionsSubmit}>Complete Setup Summary →</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── STEP 6: SUCCESS / CERTIFICATE ────────────────────────────────────────── */}
      {step === 6 && (
        <Card variant="glass" className="space-y-6 text-center">
          <CardHeader>
            <div className="mx-auto w-16 h-16 rounded-3xl bg-slate-800 border border-slate-600 text-sky-300 flex items-center justify-center shadow-xl">
              <Shield className="w-8 h-8" />
            </div>

            <Badge variant="warn" className="mx-auto mt-2">
              SIMTRACE™ SETUP SUMMARY
            </Badge>

            <CardTitle className="text-2xl sm:text-3xl text-white font-extrabold pt-2">
              Account Setup Summary
            </CardTitle>
            <CardDescription className="max-w-md mx-auto">
              Your account is verified. Device registration is recorded only if the API accepted it; ownership verification and optional family, recovery and permission workflows may still be pending.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            {/* Setup status summary; this is not a security certificate. */}
            <div className="p-6 bg-slate-950 border border-slate-700 rounded-3xl text-left space-y-4 shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 right-0 p-4 opacity-10">
                <ShieldCheck className="w-32 h-32 text-emerald-400" />
              </div>

              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <div className="text-[10px] font-mono text-slate-400">DEVICE REGISTRATION RECORD</div>
                  <div className="font-mono font-bold text-white text-sm">
                    {device.brand} {device.model}
                  </div>
                </div>
                <Badge variant={device.bound ? "warn" : "danger"}>{device.bound ? "OWNERSHIP VERIFICATION PENDING" : "DEVICE NOT REGISTERED"}</Badge>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                <div>
                  <div className="text-slate-500 text-[10px]">DEVICE IDENTIFIER</div>
                  <div className="text-emerald-300 font-bold">{device.imei ? `••••${device.imei.replace(/\D/g, "").slice(-4)}` : "Not provided"}</div>
                </div>

                <div>
                  <div className="text-slate-500 text-[10px]">FAMILY SAFETY</div>
                  <div className="text-purple-300 font-bold">Not configured</div>
                </div>

                <div>
                  <div className="text-slate-500 text-[10px]">RECOVERY</div>
                  <div className="text-rose-300 font-bold">Available after ownership review</div>
                </div>

                <div>
                  <div className="text-slate-500 text-[10px]">OPTIONAL PERMISSIONS</div>
                  <div className="text-amber-300 font-bold">Not granted by this page</div>
                </div>
              </div>

              {/* Live Checklist */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800/80 text-xs text-slate-300 font-mono">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Account identity verified</span>
                </div>
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                  <span>SIM-change detection is not enabled in this build</span>
                </div>
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                  <span>Device registration: {device.bound ? "submitted; ownership review pending" : "not submitted"}</span>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button
                size="lg"
                variant="module"
                module="device-dna"
                onClick={handleFinish}
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                Open Device Console
              </Button>

            </div>
          </CardContent>
        </Card>
      )}

      {/* ── IMEI HELP MODAL ────────────────────────────────────────────────────────── */}
      {showImeiHelpModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-sky-400" />
                How to Locate Your 15-Digit IMEI
              </h3>
              <button
                onClick={() => setShowImeiHelpModal(false)}
                className="text-xs text-slate-400 hover:text-white font-mono"
              >
                ✕ Close
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-300">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                <strong className="text-white block font-mono">Method 1: Phone Dialer (Instant)</strong>
                <p>Open your phone app and dial <code className="text-sky-300 font-bold">*#06#</code>. The 15-digit IMEI will appear automatically on screen.</p>
              </div>

              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                <strong className="text-white block font-mono">Method 2: Device Settings</strong>
                <p><strong>iOS:</strong> Settings → General → About → IMEI.</p>
                <p><strong>Android:</strong> Settings → About Phone → Status → IMEI.</p>
              </div>

              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                <strong className="text-white block font-mono">Method 3: Physical Device / Box</strong>
                <p>Printed on the back of the phone, SIM card tray, or original purchase box packaging.</p>
              </div>
            </div>


          </div>
        </div>
      )}

    </div>
  );
}
