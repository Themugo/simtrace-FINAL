"use client";
import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";

// ── Risk Meter ────────────────────────────────────────────────────────────────
interface RiskMeterProps {
  score: number;
}

function RiskMeter({ score }: RiskMeterProps) {
  const color = score >= 70 ? "var(--rose)" : score >= 35 ? "var(--amber)" : "var(--emerald)";
  const label = score >= 70 ? "HIGH RISK"   : score >= 35 ? "MEDIUM RISK"  : "LOW RISK";
  const r = 32; const circ = 2 * Math.PI * r;
  const dash = circ - (score / 100) * circ;
  return (
    <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:6 }}>
      <svg width={88} height={88} viewBox="0 0 88 88">
        <circle cx="44" cy="44" r={r} fill="none" stroke="var(--border)" strokeWidth="7"/>
        <circle cx="44" cy="44" r={r} fill="none" stroke={color} strokeWidth="7"
          strokeDasharray={circ} strokeDashoffset={dash} strokeLinecap="round"
          transform="rotate(-90 44 44)" style={{ transition:"stroke-dashoffset 0.8s cubic-bezier(0.4,0,0.2,1)" }}/>
        <text x="44" y="49" textAnchor="middle" fontSize="16" fontWeight="800" fill={color}>{score}</text>
      </svg>
      <span style={{ fontSize:"0.72rem", fontWeight:700, color, letterSpacing:"0.06em" }}>{label}</span>
    </div>
  );
}

// ── Main IMEI page ────────────────────────────────────────────────────────────
interface ImeiResult {
  imei?: string;
  make?: string;
  model?: string;
  riskScore?: number;
  status?: string;
  stolen?: boolean;
  found?: boolean;
  ownershipVerified?: boolean;
}

function ImeiPageInner() {
  const params               = useSearchParams();
  const { user }             = useAuth();
  const [imei,     setImei]  = useState(params.get("q") || "");
  const [result,   setResult]= useState<ImeiResult | null>(null);
  const [error,    setError] = useState("");
  const [loading,  setLoading]= useState(false);
  const [quota, setQuota] = useState<{dailyLimit:number;used:number;remaining:number;resetsAt:string} | null>(null);

  useEffect(() => {
    if (!user) return;
    api.get("/api/imei/policy").then(setQuota).catch(() => setQuota(null));
    if (params.get("q")) doCheck(params.get("q"));
  }, [user]);

  async function doCheck(val?: string | null) {
    if (!user) { setError("Sign in to use your administrator-limited IMEI verification allowance."); return; }
    const clean = (val || imei).replace(/\D/g,"");
    if (!clean.match(/^\d{15,17}$/)) { setError("Enter a valid IMEI — 15 to 17 digits"); return; }
    setError(""); setLoading(true); setResult(null);
    try {
      const r = await api.imeiLookup(clean);
      setResult(r);
      if (r.quota) setQuota({ dailyLimit:r.quota.limit, used:r.quota.used, remaining:r.quota.remaining, resetsAt:r.quota.resetsAt });
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  }


  const statusColor: Record<string, string> = { active:"var(--emerald)", stolen:"var(--rose)", blacklisted:"var(--amber)", lost:"var(--rose)", recovery_in_progress:"var(--amber)", recovered:"var(--sky)", unknown:"var(--muted)" };

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom:"1.75rem" }}>
        <div style={{ display:"inline-flex", alignItems:"center", gap:"0.5rem", background:"rgba(56,189,248,0.08)", border:"1px solid rgba(56,189,248,0.15)", borderRadius:20, padding:"3px 12px", marginBottom:"0.75rem", fontSize:"0.78rem", color:"var(--sky)" }}>
          🔒 Personal account · Usage limited
        </div>
        <h1 style={{ marginBottom:"0.35rem" }}>IMEI Checker</h1>
        <p className="text-muted">Check SIMTRACE's internal device records before purchase or when needed. Dial <strong style={{ color:"var(--text)" }}>*#06#</strong> to find an IMEI. A result is not a substitute for independent proof of ownership or an external registry check.</p>
        {quota && <p className="text-muted" style={{fontSize:"0.8rem",marginTop:8}}>Today's UTC allowance: <strong>{quota.remaining} of {quota.dailyLimit}</strong> checks remaining. Resets at {new Date(quota.resetsAt).toLocaleString()}.</p>}
        {!user && <p className="text-muted">Sign in to use IMEI verification. <Link href="/login">Sign in</Link></p>}
      </div>

      {/* ── Single check ── */}
      <div>
          <form onSubmit={e => { e.preventDefault(); doCheck(); }} style={{ display:"flex", gap:"0.6rem", marginBottom:"1.5rem", flexWrap:"wrap" }}>
            <div style={{ flex:1, minWidth:240, position:"relative" }}>
              <input value={imei} onChange={e => { setImei(e.target.value); setError(""); setResult(null); }}
                placeholder="Enter IMEI — e.g. 356938035643809"
                inputMode="numeric" maxLength={17}
                style={{ paddingLeft:"2.75rem", height:50, fontSize:"0.95rem" }} />
              <span style={{ position:"absolute", left:"0.9rem", top:"50%", transform:"translateY(-50%)", fontSize:"1.1rem", pointerEvents:"none" }}>📱</span>
            </div>
            <button type="submit" className="btn-primary" disabled={loading} style={{ height:50, padding:"0 1.75rem", fontSize:"0.95rem", whiteSpace:"nowrap" }}>
              {loading ? "⟳ Checking…" : "Check IMEI"}
            </button>
          </form>

          {error && (
            <div style={{ background:"rgba(251,113,133,0.1)", border:"1px solid rgba(251,113,133,0.2)", borderRadius:"var(--r)", padding:"0.65rem 0.9rem", color:"var(--rose)", fontSize:"0.9rem", marginBottom:"1rem" }}>
              ⚠️ {error}
            </div>
          )}

          {loading && (
            <div style={{ display:"flex", gap:"1rem" }}>
              {[1,2,3].map(i => <div key={i} className="card" style={{ flex:1, height:100, opacity:0.4, animation:"shimmer 1.5s infinite" }} />)}
            </div>
          )}

          {result && !loading && (
            <div style={{ display:"grid", gridTemplateColumns:"auto 1fr", gap:"1.25rem", alignItems:"start" }}>
              {/* Risk gauge */}
              <div className="card" style={{ textAlign:"center", minWidth:140 }}>
                {typeof result.riskScore === "number" && <RiskMeter score={result.riskScore} />}
                <div style={{ marginTop:"1rem", paddingTop:"1rem", borderTop:"1px solid var(--border)" }}>
                  <div style={{ fontSize:"0.68rem", color:"var(--muted)", marginBottom:4, textTransform:"uppercase", letterSpacing:"0.06em" }}>Status</div>
                  <span style={{ display:"inline-block", background:`${statusColor[result.status||"unknown"]||"var(--muted)"}18`, color:statusColor[result.status||"unknown"]||"var(--muted)", padding:"3px 12px", borderRadius:20, fontSize:"0.78rem", fontWeight:700, textTransform:"uppercase" }}>
                    {result.status || "unknown"}
                  </span>
                </div>
              </div>

              {/* Details */}
              <div style={{ display:"flex", flexDirection:"column", gap:"1rem" }}>
                {/* Device info */}
                <div className="card">
                  <div style={{ fontSize:"0.72rem", color:"var(--muted)", fontWeight:600, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:"0.85rem" }}>
                    Device Information
                  </div>
                  <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0.75rem" }}>
                    {([
                      ["IMEI",      result.imei || imei.replace(/\D/g,""), true],
                      ["Make",      result.make  || "Unknown"],
                      ["Model",     result.model || "Unknown"],
                      ["Ownership verified", result.ownershipVerified ? "Yes" : "Not verified by SIMTRACE"],
                    ] as const).map(([k,v,mono]) => (
                      <div key={k} style={{ background:"var(--bg)", borderRadius:8, padding:"0.6rem 0.85rem" }}>
                        <div style={{ fontSize:"0.68rem", color:"var(--muted)", marginBottom:2, textTransform:"uppercase", letterSpacing:"0.06em" }}>{k}</div>
                        <div style={{ fontFamily:mono?"var(--mono)":undefined, fontSize:"0.88rem", color:"var(--text)", fontWeight:500 }}>{v}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Stolen warning */}
                {result.stolen && (
                  <div style={{ background:"rgba(251,113,133,0.08)", border:"1px solid rgba(251,113,133,0.25)", borderRadius:"var(--r-lg)", padding:"1rem 1.25rem" }}>
                    <div style={{ fontWeight:700, color:"var(--rose)", marginBottom:"0.35rem" }}>🚨 Adverse SIMTRACE record</div>
                    <p style={{ color:"var(--text2)", fontSize:"0.88rem", margin:0, lineHeight:1.6 }}>
                      SIMTRACE records indicate this identifier is reported stolen or restricted. Do not proceed with the transaction; seek independent verification and contact the appropriate authority.
                    </p>
                  </div>
                )}

                {/* Clean result */}
                {result.found && !result.stolen && result.status === "active" && (
                  <div style={{ background:"rgba(52,211,153,0.08)", border:"1px solid rgba(52,211,153,0.2)", borderRadius:"var(--r-lg)", padding:"0.85rem 1.1rem", display:"flex", alignItems:"center", gap:"0.75rem" }}>
                    <div style={{ width:36, height:36, borderRadius:"50%", background:"rgba(52,211,153,0.15)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:"1.1rem", flexShrink:0 }}>✅</div>
                    <div>
                      <div style={{ fontWeight:700, color:"var(--emerald)", marginBottom:2 }}>No adverse SIMTRACE record</div>
                      <div style={{ color:"var(--text2)", fontSize:"0.85rem" }}>No adverse SIMTRACE record was found. This is not a guarantee that the device is free of claims or restrictions in external registries.</div>
                    </div>
                  </div>
                )}

                {/* Not found */}
                {!result.found && (
                  <div style={{ background:"rgba(56,189,248,0.06)", border:"1px solid rgba(56,189,248,0.15)", borderRadius:"var(--r-lg)", padding:"0.85rem 1.1rem" }}>
                    <div style={{ fontWeight:600, color:"var(--sky)", marginBottom:2 }}>Not in SimTrace database</div>
                    <p style={{ color:"var(--text2)", fontSize:"0.85rem", margin:0 }}>
                      This IMEI isn't registered. <a href="/login" style={{ color:"var(--sky)" }}>Sign in</a> to register and protect it.
                    </p>
                  </div>
                )}

                {/* Actions */}
                {user && (
                  <div style={{ display:"flex", gap:"0.6rem", flexWrap:"wrap" }}>
                    <Link href="/recovery"
                      style={{ background:"rgba(251,113,133,0.1)", border:"1px solid rgba(251,113,133,0.25)", color:"var(--rose)", borderRadius:"var(--r)", padding:"6px 16px", fontSize:"0.85rem", fontWeight:600, textDecoration:"none" }}>
                      Open recovery workspace
                    </Link>
                    <Link href="/devices"
                      style={{ background:"var(--surface)", border:"1px solid var(--border2)", color:"var(--text2)", borderRadius:"var(--r)", padding:"6px 16px", fontSize:"0.85rem", fontWeight:600, textDecoration:"none" }}>
                      Register Device
                    </Link>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

    </div>
  );
}

export default function ImeiPage() {
  return (
    <Suspense fallback={<div style={{ padding:"2rem", color:"var(--muted)", textAlign:"center" }}>Loading…</div>}>
      <ImeiPageInner />
    </Suspense>
  );
}
