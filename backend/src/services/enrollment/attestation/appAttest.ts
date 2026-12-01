/**
 * Apple App Attest — server-side attestation and assertion verification.
 * Reference: https://developer.apple.com/documentation/DeviceCheck/validating-apps-that-connect-to-your-server
 *
 * Binding: clientDataHash (attestation) = SHA-256("SIMTRACE-AA-V1\n" + installationId + "\n" + challenge).
 * The trust anchor (Apple App Attestation Root CA) is supplied by the operator through
 * APPLE_APP_ATTEST_ROOT_CA_PEM; without it attestation is reported as `not_configured`
 * and never as verified.
 */
import crypto, { X509Certificate } from "node:crypto";
import { decodeCbor, cborMapGet, type CborValue } from "./cbor.js";
import { extractAppleNonce } from "./der.js";
import { sha256 } from "../crypto.js";

export interface AppAttestConfig {
  teamId?: string;
  bundleId?: string;
  rootCaPem?: string;
  allowDevelopmentEnvironment: boolean;
}

export interface AppAttestAttestationResult {
  outcome: "verified" | "rejected" | "not_configured";
  reasons: string[];
  publicKeySpki?: string;
  counter?: number;
  environment?: "production" | "development";
  receiptDigest?: string;
}

export interface AppAttestAssertionResult { valid: boolean; counter?: number; reasons: string[] }

export interface AppAttestVerifier {
  readonly configured: boolean;
  verifyAttestation(input: { keyId: string; attestationObject: string; clientDataHash: Buffer; now: Date }): Promise<AppAttestAttestationResult>;
  verifyAssertion(input: { assertion: string; clientData: Buffer; publicKeySpki: string; previousCounter: number }): AppAttestAssertionResult;
}

export function appAttestClientDataHash(installationId: string, challenge: string): Buffer {
  return sha256(`SIMTRACE-AA-V1\n${installationId}\n${challenge}`);
}

const AAGUID_PRODUCTION = Buffer.concat([Buffer.from("appattest", "ascii"), Buffer.alloc(7)]);
const AAGUID_DEVELOPMENT = Buffer.from("appattestdevelop", "ascii");

function uncompressedPoint(key: crypto.KeyObject): Buffer {
  const jwk = key.export({ format: "jwk" }) as { x?: string; y?: string; crv?: string };
  if (jwk.crv !== "P-256" || !jwk.x || !jwk.y) throw new Error("not_p256");
  return Buffer.concat([Buffer.from([0x04]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]);
}

export function parseAuthenticatorData(authData: Buffer): { rpIdHash: Buffer; flags: number; counter: number; aaguid?: Buffer; credentialId?: Buffer } {
  if (authData.length < 37) throw new Error("authenticator_data_truncated");
  const rpIdHash = authData.subarray(0, 32);
  const flags = authData[32];
  const counter = authData.readUInt32BE(33);
  if (authData.length < 55) return { rpIdHash, flags, counter };
  const aaguid = authData.subarray(37, 53);
  const credentialIdLength = authData.readUInt16BE(53);
  if (55 + credentialIdLength > authData.length) throw new Error("credential_id_truncated");
  return { rpIdHash, flags, counter, aaguid, credentialId: authData.subarray(55, 55 + credentialIdLength) };
}

function asBuffer(value: CborValue | undefined): Buffer | undefined {
  return Buffer.isBuffer(value) ? value : undefined;
}

export class AppleAppAttestVerifier implements AppAttestVerifier {
  private readonly root?: X509Certificate;
  private readonly rootError?: string;

  constructor(private readonly config: AppAttestConfig) {
    if (config.rootCaPem) {
      try { this.root = new X509Certificate(config.rootCaPem); } catch { this.rootError = "root_ca_unparseable"; }
    }
  }

  get configured(): boolean {
    return Boolean(this.config.teamId && this.config.bundleId && this.root && !this.rootError);
  }

  private appIdHash(): Buffer {
    return sha256(`${this.config.teamId}.${this.config.bundleId}`);
  }

  async verifyAttestation(input: { keyId: string; attestationObject: string; clientDataHash: Buffer; now: Date }): Promise<AppAttestAttestationResult> {
    if (!this.configured) return { outcome: "not_configured", reasons: [this.rootError ?? "app_attest_not_configured"] };
    const reasons: string[] = [];
    const reject = (reason: string): AppAttestAttestationResult => ({ outcome: "rejected", reasons: [...reasons, reason] });
    let keyIdBytes: Buffer;
    let decoded: CborValue;
    try {
      keyIdBytes = Buffer.from(input.keyId, "base64");
      if (keyIdBytes.length !== 32) return reject("key_id_invalid");
      const raw = Buffer.from(input.attestationObject, "base64");
      if (raw.length === 0 || raw.length > 16_384) return reject("attestation_size_invalid");
      decoded = decodeCbor(raw);
    } catch {
      return reject("attestation_unparseable");
    }
    if (cborMapGet(decoded, "fmt") !== "apple-appattest") return reject("attestation_format_invalid");
    const statement = cborMapGet(decoded, "attStmt");
    const authData = asBuffer(cborMapGet(decoded, "authData"));
    const x5c = cborMapGet(statement as CborValue, "x5c");
    const receipt = asBuffer(cborMapGet(statement as CborValue, "receipt"));
    if (!authData || !Array.isArray(x5c) || x5c.length < 2 || !x5c.every(Buffer.isBuffer)) return reject("attestation_structure_invalid");

    // 1. Certificate chain: credCert ← intermediate ← configured Apple root.
    let leaf: X509Certificate;
    let intermediate: X509Certificate;
    try {
      leaf = new X509Certificate(x5c[0] as Buffer);
      intermediate = new X509Certificate(x5c[1] as Buffer);
    } catch {
      return reject("certificate_unparseable");
    }
    const now = input.now.getTime();
    const valid = (cert: X509Certificate) => new Date(cert.validFrom).getTime() <= now && now <= new Date(cert.validTo).getTime();
    if (!leaf.checkIssued(intermediate) || !leaf.verify(intermediate.publicKey)) return reject("certificate_chain_invalid");
    if (!intermediate.checkIssued(this.root!) || !intermediate.verify(this.root!.publicKey)) return reject("certificate_chain_untrusted");
    if (!valid(leaf) || !valid(intermediate) || !valid(this.root!)) return reject("certificate_expired");

    // 2–4. Nonce = SHA256(authData || clientDataHash) must equal the credCert extension value.
    const expectedNonce = sha256(Buffer.concat([authData, input.clientDataHash]));
    let embedded: Buffer | null;
    try { embedded = extractAppleNonce(leaf.raw); } catch { embedded = null; }
    if (!embedded || embedded.length !== 32 || !crypto.timingSafeEqual(embedded, expectedNonce)) return reject("nonce_mismatch");

    // 5. SHA256(public key point) must equal the key identifier.
    let point: Buffer;
    try { point = uncompressedPoint(leaf.publicKey); } catch { return reject("credential_key_invalid"); }
    if (!sha256(point).equals(keyIdBytes)) return reject("key_id_mismatch");

    // 6–9. Authenticator data checks.
    let parsed: ReturnType<typeof parseAuthenticatorData>;
    try { parsed = parseAuthenticatorData(authData); } catch { return reject("authenticator_data_invalid"); }
    if (!parsed.rpIdHash.equals(this.appIdHash())) return reject("app_identity_mismatch");
    if (parsed.counter !== 0) return reject("counter_not_zero");
    let environment: "production" | "development";
    if (parsed.aaguid?.equals(AAGUID_PRODUCTION)) environment = "production";
    else if (parsed.aaguid?.equals(AAGUID_DEVELOPMENT)) {
      if (!this.config.allowDevelopmentEnvironment) return reject("development_environment_not_allowed");
      environment = "development";
    } else return reject("aaguid_invalid");
    if (!parsed.credentialId?.equals(keyIdBytes)) return reject("credential_id_mismatch");

    return {
      outcome: "verified",
      reasons,
      publicKeySpki: (leaf.publicKey.export({ format: "der", type: "spki" }) as Buffer).toString("base64"),
      counter: 0,
      environment,
      receiptDigest: receipt ? crypto.createHash("sha256").update(receipt).digest("hex") : undefined,
    };
  }

  verifyAssertion(input: { assertion: string; clientData: Buffer; publicKeySpki: string; previousCounter: number }): AppAttestAssertionResult {
    if (!this.configured) return { valid: false, reasons: ["app_attest_not_configured"] };
    let decoded: CborValue;
    try {
      const raw = Buffer.from(input.assertion, "base64");
      if (raw.length === 0 || raw.length > 4096) return { valid: false, reasons: ["assertion_size_invalid"] };
      decoded = decodeCbor(raw);
    } catch {
      return { valid: false, reasons: ["assertion_unparseable"] };
    }
    const signature = asBuffer(cborMapGet(decoded, "signature"));
    const authenticatorData = asBuffer(cborMapGet(decoded, "authenticatorData"));
    if (!signature || !authenticatorData) return { valid: false, reasons: ["assertion_structure_invalid"] };
    const nonce = sha256(Buffer.concat([authenticatorData, sha256(input.clientData)]));
    let ok = false;
    try {
      const key = crypto.createPublicKey({ key: Buffer.from(input.publicKeySpki, "base64"), format: "der", type: "spki" });
      ok = crypto.verify("sha256", nonce, { key, dsaEncoding: "der" }, signature);
    } catch { ok = false; }
    if (!ok) return { valid: false, reasons: ["assertion_signature_invalid"] };
    let parsed: ReturnType<typeof parseAuthenticatorData>;
    try { parsed = parseAuthenticatorData(authenticatorData); } catch { return { valid: false, reasons: ["authenticator_data_invalid"] }; }
    if (!parsed.rpIdHash.equals(this.appIdHash())) return { valid: false, reasons: ["app_identity_mismatch"] };
    if (parsed.counter <= input.previousCounter) return { valid: false, counter: parsed.counter, reasons: ["counter_not_incremented"] };
    return { valid: true, counter: parsed.counter, reasons: [] };
  }
}
