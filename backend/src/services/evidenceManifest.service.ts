import crypto from "node:crypto";
import { AppError } from "../utils/AppError.js";

export function assertEvidenceManifestSigningReady(): void {
  const privatePem = process.env.EVIDENCE_MANIFEST_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!privatePem) throw new AppError("Evidence manifest signing is not configured. Export is unavailable.", 503, "EVIDENCE_SIGNING_UNAVAILABLE");
  try { const key = crypto.createPrivateKey(privatePem); if (key.asymmetricKeyType !== "ed25519") throw new Error("wrong key type"); }
  catch { throw new AppError("Evidence manifest signing key is invalid. Export is unavailable.", 503, "EVIDENCE_SIGNING_UNAVAILABLE"); }
}

export function signEvidenceManifest(manifest: Record<string, unknown>): {
  algorithm: "Ed25519"; digest: string; signature: string; publicKeySpkiDerBase64: string;
} {
  const privatePem = process.env.EVIDENCE_MANIFEST_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!privatePem) throw new AppError("Evidence manifest signing is not configured. Export is unavailable.", 503, "EVIDENCE_SIGNING_UNAVAILABLE");
  let privateKey: crypto.KeyObject;
  try { privateKey = crypto.createPrivateKey(privatePem); }
  catch { throw new AppError("Evidence manifest signing key is invalid. Export is unavailable.", 503, "EVIDENCE_SIGNING_UNAVAILABLE"); }
  if (privateKey.asymmetricKeyType !== "ed25519") throw new AppError("Evidence manifest key must be Ed25519.", 503, "EVIDENCE_SIGNING_UNAVAILABLE");
  const canonical = JSON.stringify(sortKeys(manifest));
  const bytes = Buffer.from(canonical, "utf8");
  const digest = crypto.createHash("sha256").update(bytes).digest("hex");
  const signature = crypto.sign(null, bytes, privateKey).toString("base64");
  const publicKey = crypto.createPublicKey(privateKey).export({ type: "spki", format: "der" }).toString("base64");
  return { algorithm: "Ed25519", digest, signature, publicKeySpkiDerBase64: publicKey };
}

export function verifyEvidenceManifestSignature(manifest: Record<string, unknown>, signature: string, publicKeySpkiDerBase64: string): boolean {
  try {
    const canonical = JSON.stringify(sortKeys(manifest));
    const publicKey = crypto.createPublicKey({ key: Buffer.from(publicKeySpkiDerBase64, "base64"), type: "spki", format: "der" });
    return crypto.verify(null, Buffer.from(canonical, "utf8"), publicKey, Buffer.from(signature, "base64"));
  } catch { return false; }
}

function sortKeys(value: any): any {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") return Object.keys(value).sort().reduce((out, key) => { out[key] = sortKeys(value[key]); return out; }, {} as Record<string, unknown>);
  return value;
}
