import fs from "node:fs";
import crypto from "node:crypto";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node backend/scripts/verify-evidence-manifest.mjs <manifest-response.json>");
  process.exit(2);
}
function sortKeys(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") return Object.keys(value).sort().reduce((out, key) => { out[key] = sortKeys(value[key]); return out; }, {});
  return value;
}
try {
  const response = JSON.parse(fs.readFileSync(file, "utf8"));
  const manifest = response.manifest;
  const signed = response.signature;
  if (!manifest || signed?.algorithm !== "Ed25519" || !signed.signature || !signed.publicKeySpkiDerBase64 || !signed.digest) throw new Error("Unsupported or incomplete manifest response");
  const canonical = Buffer.from(JSON.stringify(sortKeys(manifest)), "utf8");
  const digest = crypto.createHash("sha256").update(canonical).digest("hex");
  if (digest !== signed.digest) throw new Error("Manifest SHA-256 digest mismatch");
  const publicKey = crypto.createPublicKey({ key: Buffer.from(signed.publicKeySpkiDerBase64, "base64"), type: "spki", format: "der" });
  if (!crypto.verify(null, canonical, publicKey, Buffer.from(signed.signature, "base64"))) throw new Error("Ed25519 signature verification failed");
  console.log(JSON.stringify({ valid: true, algorithm: "Ed25519", digest, evidenceId: manifest.evidence?.id, custodyEvents: manifest.custody?.length ?? 0 }, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : "Manifest verification failed");
  process.exit(1);
}
