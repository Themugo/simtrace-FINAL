/** Pure SIMTRACE protocol v1 helpers (no native or Expo dependencies) — unit-tested against the backend. */
import CryptoJS from "crypto-js";

function toBase64Url(words: unknown): string {
  return CryptoJS.enc.Base64.stringify(words).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function keyIdFromSpki(spkiBase64: string): string {
  return toBase64Url(CryptoJS.SHA256(CryptoJS.enc.Base64.parse(spkiBase64)));
}

export function proofOfPossessionPayload(installationId: string, purpose: string, challenge: string, keyId: string): string {
  return ["SIMTRACE-POP-V1", installationId, purpose, challenge, keyId].join("\n");
}

export function canonicalRequest(input: { method: string; path: string; installationId: string; keyId: string; timestamp: string; nonce: string; body: string }): string {
  return ["SIMTRACE-REQ-V1", input.method.toUpperCase(), input.path, input.installationId, input.keyId, input.timestamp, input.nonce,
    toBase64Url(CryptoJS.SHA256(CryptoJS.enc.Utf8.parse(input.body)))].join("\n");
}
