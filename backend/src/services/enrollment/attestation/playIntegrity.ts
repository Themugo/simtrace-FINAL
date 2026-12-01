/**
 * Google Play Integrity — server-side verification (standard request flow).
 * Reference: https://developer.android.com/google/play/integrity/overview
 *
 * The app obtains a token with StandardIntegrityManager using
 *   requestHash = base64url(SHA-256("SIMTRACE-PI-V1\n" + installationId + "\n" + challenge))
 * and sends the opaque token to SIMTRACE. The backend decodes it ONLY through Google's
 * `decodeIntegrityToken` endpoint, authenticated with a Google Cloud service account held
 * server-side. A client-supplied verdict or boolean is never accepted.
 */
import crypto from "node:crypto";
import { b64url, sha256 } from "../crypto.js";

export interface PlayIntegrityConfig {
  packageName?: string;
  serviceAccountJson?: string;
  allowedCertificateSha256: string[]; // upper-case hex
  requireLicensed: boolean;
  maxTokenAgeSeconds: number;
}

export interface PlayIntegrityResult {
  outcome: "verified" | "rejected" | "unavailable" | "not_configured";
  reasons: string[];
  verdict: {
    appRecognitionVerdict?: string;
    deviceRecognitionVerdict?: string[];
    appLicensingVerdict?: string;
    versionCode?: string;
    tokenTimestamp?: string;
  };
}

export interface PlayIntegrityVerifier {
  readonly configured: boolean;
  verify(input: { token: string; expectedRequestHash: string; now: Date }): Promise<PlayIntegrityResult>;
}

export function playIntegrityRequestHash(installationId: string, challenge: string): string {
  return b64url(sha256(`SIMTRACE-PI-V1\n${installationId}\n${challenge}`));
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

interface ServiceAccount { client_email: string; private_key: string; token_uri?: string }

function parseServiceAccount(json?: string): ServiceAccount | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json);
    if (typeof parsed.client_email === "string" && typeof parsed.private_key === "string") return parsed;
  } catch { /* fall through */ }
  return null;
}

function hexToBase64Url(hex: string): string {
  return b64url(Buffer.from(hex, "hex"));
}

/** Pure verdict evaluation (unit-testable independently of the Google API). */
export function evaluatePlayIntegrityPayload(payload: any, input: { expectedRequestHash: string; now: Date }, config: PlayIntegrityConfig): PlayIntegrityResult {
  const reasons: string[] = [];
  const request = payload?.requestDetails ?? {};
  const app = payload?.appIntegrity ?? {};
  const device = payload?.deviceIntegrity ?? {};
  const account = payload?.accountDetails ?? {};
  const deviceVerdicts: string[] = Array.isArray(device.deviceRecognitionVerdict) ? device.deviceRecognitionVerdict.map(String) : [];
  const timestampMs = Number(request.timestampMillis);

  if (request.requestPackageName !== config.packageName) reasons.push("request_package_mismatch");
  const presentedHash = typeof request.requestHash === "string" ? request.requestHash : undefined;
  if (!presentedHash || presentedHash.length !== input.expectedRequestHash.length ||
      !crypto.timingSafeEqual(Buffer.from(presentedHash), Buffer.from(input.expectedRequestHash))) {
    reasons.push("request_binding_mismatch");
  }
  if (!Number.isFinite(timestampMs)) reasons.push("token_timestamp_missing");
  else {
    const ageSeconds = (input.now.getTime() - timestampMs) / 1000;
    if (ageSeconds > config.maxTokenAgeSeconds) reasons.push("token_expired");
    if (ageSeconds < -60) reasons.push("token_timestamp_in_future");
  }
  if (app.appRecognitionVerdict !== "PLAY_RECOGNIZED") reasons.push("app_not_play_recognized");
  if (app.packageName !== undefined && app.packageName !== config.packageName) reasons.push("app_package_mismatch");
  const digests: string[] = Array.isArray(app.certificateSha256Digest) ? app.certificateSha256Digest.map(String) : [];
  const allowed = new Set(config.allowedCertificateSha256.flatMap((hex) => [hex.toUpperCase(), hexToBase64Url(hex)]));
  if (!digests.some((digest) => allowed.has(digest) || allowed.has(digest.toUpperCase()))) reasons.push("signing_certificate_not_allowed");
  if (!deviceVerdicts.includes("MEETS_DEVICE_INTEGRITY") && !deviceVerdicts.includes("MEETS_STRONG_INTEGRITY")) reasons.push("device_integrity_not_met");
  if (config.requireLicensed && account.appLicensingVerdict !== "LICENSED") reasons.push("app_not_licensed");

  return {
    outcome: reasons.length === 0 ? "verified" : "rejected",
    reasons,
    verdict: {
      appRecognitionVerdict: app.appRecognitionVerdict,
      deviceRecognitionVerdict: deviceVerdicts,
      appLicensingVerdict: account.appLicensingVerdict,
      versionCode: app.versionCode === undefined ? undefined : String(app.versionCode),
      tokenTimestamp: Number.isFinite(timestampMs) ? new Date(timestampMs).toISOString() : undefined,
    },
  };
}

export class GooglePlayIntegrityVerifier implements PlayIntegrityVerifier {
  private cachedAccessToken?: { token: string; expiresAt: number };
  private readonly account: ServiceAccount | null;

  constructor(private readonly config: PlayIntegrityConfig, private readonly fetchImpl: FetchLike = (globalThis.fetch as unknown as FetchLike)) {
    this.account = parseServiceAccount(config.serviceAccountJson);
  }

  get configured(): boolean {
    return Boolean(this.config.packageName && this.account && this.config.allowedCertificateSha256.length > 0);
  }

  private async accessToken(now: Date): Promise<string> {
    if (this.cachedAccessToken && this.cachedAccessToken.expiresAt - 60_000 > now.getTime()) return this.cachedAccessToken.token;
    const account = this.account!;
    const tokenUri = account.token_uri || "https://oauth2.googleapis.com/token";
    const iat = Math.floor(now.getTime() / 1000);
    const header = b64url(Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })));
    const claims = b64url(Buffer.from(JSON.stringify({
      iss: account.client_email, scope: "https://www.googleapis.com/auth/playintegrity", aud: tokenUri, iat, exp: iat + 3600,
    })));
    const signature = b64url(crypto.sign("RSA-SHA256", Buffer.from(`${header}.${claims}`), account.private_key));
    const response = await this.fetchImpl(tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${signature}` }).toString(),
    });
    if (!response.ok) throw new Error(`google_oauth_${response.status}`);
    const body = await response.json();
    if (typeof body.access_token !== "string") throw new Error("google_oauth_no_token");
    this.cachedAccessToken = { token: body.access_token, expiresAt: now.getTime() + Number(body.expires_in ?? 3600) * 1000 };
    return body.access_token;
  }

  async verify(input: { token: string; expectedRequestHash: string; now: Date }): Promise<PlayIntegrityResult> {
    if (!this.configured) return { outcome: "not_configured", reasons: ["play_integrity_not_configured"], verdict: {} };
    if (typeof input.token !== "string" || input.token.length < 20 || input.token.length > 16_384) {
      return { outcome: "rejected", reasons: ["token_malformed"], verdict: {} };
    }
    let payload: any;
    try {
      const accessToken = await this.accessToken(input.now);
      const response = await this.fetchImpl(
        `https://playintegrity.googleapis.com/v1/${encodeURIComponent(this.config.packageName!)}:decodeIntegrityToken`,
        { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ integrity_token: input.token }) },
      );
      if (response.status === 400) return { outcome: "rejected", reasons: ["token_invalid"], verdict: {} };
      if (!response.ok) return { outcome: "unavailable", reasons: [`decode_failed_${response.status}`], verdict: {} };
      payload = (await response.json())?.tokenPayloadExternal;
    } catch {
      return { outcome: "unavailable", reasons: ["play_integrity_service_unreachable"], verdict: {} };
    }
    if (!payload) return { outcome: "rejected", reasons: ["token_payload_missing"], verdict: {} };
    return evaluatePlayIntegrityPayload(payload, input, this.config);
  }
}
