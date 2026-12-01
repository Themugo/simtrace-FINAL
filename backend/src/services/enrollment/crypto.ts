/**
 * SIMTRACE installation cryptography (protocol v1).
 *
 * Algorithm: ECDSA over NIST P-256 (prime256v1) with SHA-256 ("ES256").
 *   - Supported natively by Android Keystore (TEE/StrongBox), the iOS Secure Enclave
 *     and WebCrypto; verified here with Node's built-in `crypto` (OpenSSL). No custom
 *     cryptographic primitives are implemented.
 * Public key:  DER SubjectPublicKeyInfo, base64.
 * Key id:      base64url(SHA-256(SPKI DER)), unpadded (43 chars).
 * Signature:   ASN.1 DER ECDSA-Sig-Value, base64. (WebCrypto returns IEEE-P1363 r||s;
 *              the web client converts to DER before sending.)
 *
 * Proof-of-possession (registration / rotation), UTF-8, "\n"-separated:
 *   SIMTRACE-POP-V1 | installationId | purpose | challenge | keyId
 *
 * Signed request canonical form, UTF-8, "\n"-separated:
 *   SIMTRACE-REQ-V1 | METHOD | path-with-query | installationId | keyId | timestampMs | nonce | base64url(SHA-256(raw body bytes))
 * Headers: X-Simtrace-Installation, X-Simtrace-Key-Id, X-Simtrace-Timestamp, X-Simtrace-Nonce, X-Simtrace-Signature.
 */
import crypto from "node:crypto";

export const MAX_SPKI_BYTES = 200;

export class InstallationCryptoError extends Error {
  constructor(readonly reason: string, message: string) { super(message); }
}

export function b64url(buffer: Buffer): string {
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function sha256(data: Buffer | string): Buffer {
  return crypto.createHash("sha256").update(data).digest();
}

export function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function decodeBase64Strict(value: string, label: string, maxBytes: number): Buffer {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(value)) {
    throw new InstallationCryptoError(`${label}_encoding`, `${label} must be base64 encoded`);
  }
  const buffer = Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (buffer.length === 0 || buffer.length > maxBytes) {
    throw new InstallationCryptoError(`${label}_length`, `${label} has an invalid length`);
  }
  return buffer;
}

export interface ParsedPublicKey { keyObject: crypto.KeyObject; spkiDer: Buffer; keyId: string; spkiBase64: string }

/** Accepts only EC P-256 SubjectPublicKeyInfo. Rejects RSA, other curves and private keys. */
export function parseInstallationPublicKey(spkiBase64: string): ParsedPublicKey {
  const der = decodeBase64Strict(spkiBase64, "public_key", MAX_SPKI_BYTES);
  let keyObject: crypto.KeyObject;
  try {
    keyObject = crypto.createPublicKey({ key: der, format: "der", type: "spki" });
  } catch {
    throw new InstallationCryptoError("public_key_unparseable", "Public key is not a valid SubjectPublicKeyInfo structure");
  }
  if (keyObject.asymmetricKeyType !== "ec" || keyObject.asymmetricKeyDetails?.namedCurve !== "prime256v1") {
    throw new InstallationCryptoError("public_key_algorithm", "Only ECDSA P-256 installation keys are accepted");
  }
  const canonical = keyObject.export({ format: "der", type: "spki" }) as Buffer;
  return { keyObject, spkiDer: canonical, keyId: b64url(sha256(canonical)), spkiBase64: canonical.toString("base64") };
}

export function proofOfPossessionPayload(input: { installationId: string; purpose: string; challenge: string; keyId: string }): string {
  return ["SIMTRACE-POP-V1", input.installationId, input.purpose, input.challenge, input.keyId].join("\n");
}

export function canonicalRequest(input: {
  method: string; path: string; installationId: string; keyId: string; timestamp: string; nonce: string; body: Buffer | undefined;
}): string {
  return [
    "SIMTRACE-REQ-V1",
    input.method.toUpperCase(),
    input.path,
    input.installationId,
    input.keyId,
    input.timestamp,
    input.nonce,
    b64url(sha256(input.body ?? Buffer.alloc(0))),
  ].join("\n");
}

/** Verifies a base64 DER ECDSA-SHA256 signature. Never throws on malformed signatures; returns false. */
export function verifyEs256(publicKey: crypto.KeyObject | string, payload: string | Buffer, signatureBase64: string): boolean {
  let signature: Buffer;
  try {
    signature = decodeBase64Strict(signatureBase64, "signature", 80);
  } catch {
    return false;
  }
  try {
    const key = typeof publicKey === "string" ? parseInstallationPublicKey(publicKey).keyObject : publicKey;
    return crypto.verify("sha256", typeof payload === "string" ? Buffer.from(payload, "utf8") : payload, { key, dsaEncoding: "der" }, signature);
  } catch {
    return false;
  }
}

export function randomToken(bytes = 32): string {
  return b64url(crypto.randomBytes(bytes));
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}
