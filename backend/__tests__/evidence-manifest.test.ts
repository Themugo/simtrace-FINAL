import { afterEach, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import { signEvidenceManifest, verifyEvidenceManifestSignature } from "../src/services/evidenceManifest.service.js";

afterEach(() => { delete process.env.EVIDENCE_MANIFEST_PRIVATE_KEY; });

describe("Phase 6 evidence manifest signatures", () => {
  it("signs a canonical manifest and verifies it with the derived public key", () => {
    const pair = crypto.generateKeyPairSync("ed25519");
    process.env.EVIDENCE_MANIFEST_PRIVATE_KEY = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const manifest = { schema: "SIMTRACE_EVIDENCE_MANIFEST_V1", evidence: { sha256: "a".repeat(64), sizeBytes: 123 }, events: [{ sequence: 1, action: "SUBMITTED", occurredAt: new Date("2026-11-28T00:00:00.000Z") }] };
    const signed = signEvidenceManifest(manifest);
    expect(signed.algorithm).toBe("Ed25519");
    expect(verifyEvidenceManifestSignature(manifest, signed.signature, signed.publicKeySpkiDerBase64)).toBe(true);
  });

  it("rejects a modified manifest", () => {
    const pair = crypto.generateKeyPairSync("ed25519");
    process.env.EVIDENCE_MANIFEST_PRIVATE_KEY = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const manifest = { evidence: { sha256: "b".repeat(64) } };
    const signed = signEvidenceManifest(manifest);
    expect(verifyEvidenceManifestSignature({ evidence: { sha256: "c".repeat(64) } }, signed.signature, signed.publicKeySpkiDerBase64)).toBe(false);
  });

  it("fails closed when signing key is absent", () => {
    expect(() => signEvidenceManifest({ schema: "test" })).toThrow(/not configured/i);
  });
});
