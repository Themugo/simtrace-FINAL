import { createHash, createPublicKey, verify, sign, generateKeyPairSync, type KeyObject } from "node:crypto";

export function canonicalFederationPayload(value: unknown): string {
  const stable = (input: any): any => Array.isArray(input) ? input.map(stable) : input && typeof input === "object" ? Object.fromEntries(Object.keys(input).sort().map(k => [k, stable(input[k])])) : input;
  return JSON.stringify(stable(value));
}
export function federationDigest(value: unknown): string { return createHash("sha256").update(canonicalFederationPayload(value)).digest("hex"); }
export function verifyFederationSignature(publicKeyPem: string, payload: unknown, signatureBase64: string): boolean {
  try { return verify(null, Buffer.from(canonicalFederationPayload(payload)), createPublicKey(publicKeyPem), Buffer.from(signatureBase64, "base64")); } catch { return false; }
}
/** Development-only helper. Production private keys must be generated and retained by an approved KMS/HSM adapter. */
export function generateDevelopmentEd25519KeyPair(): { publicKeyPem: string; privateKeyPem: string; fingerprint: string } {
  const pair = generateKeyPairSync("ed25519");
  const publicKeyPem = pair.publicKey.export({ type: "spki", format: "pem" }).toString();
  const privateKeyPem = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  return { publicKeyPem, privateKeyPem, fingerprint: createHash("sha256").update(publicKeyPem).digest("hex") };
}
export function signFederationPayload(privateKey: KeyObject, payload: unknown): string { return sign(null, Buffer.from(canonicalFederationPayload(payload)), privateKey).toString("base64"); }
