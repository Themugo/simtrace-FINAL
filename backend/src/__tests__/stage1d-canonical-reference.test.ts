import { describe, expect, it } from "vitest";
import { issueCanonicalReference, verifyCanonicalReference, validateCanonicalResolutionRequest } from "../services/law-enforcement/sovereignty/canonicalReference.js";

const secret = "test-only-secret-material-with-at-least-32-bytes";
describe("Stage 1D canonical opaque references", () => {
  it("issues non-semantic signed references without embedding source identifiers", () => {
    const reference = issueCanonicalReference({ kind: "INCIDENT", sourceSystem: "simtrace-core", sourceVersion: "v17", expiresAt: new Date(Date.now() + 60_000), signingSecret: secret });
    expect(reference.reference).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(reference.reference).not.toContain("v17");
    expect(verifyCanonicalReference(reference, secret)).toBe(true);
  });
  it("rejects tampering, wrong keys and expiry", () => {
    const reference = issueCanonicalReference({ kind: "DEVICE", sourceSystem: "simtrace-core", sourceVersion: "v2", expiresAt: new Date(Date.now() + 60_000), signingSecret: secret });
    expect(verifyCanonicalReference({ ...reference, sourceVersion: "v3" }, secret)).toBe(false);
    expect(verifyCanonicalReference(reference, `${secret}-wrong`)).toBe(false);
    expect(verifyCanonicalReference(reference, secret, new Date(Date.now() + 120_000))).toBe(false);
  });
  it("enforces case, assignment, purpose and field minimization", () => {
    expect(() => validateCanonicalResolutionRequest({ reference: {} as any, authorityId: "a", caseId: "c", officerId: "o", assignmentId: "x", purpose: "DEVICE_RECOVERY", requestedAttributes: ["make", "model"] })).not.toThrow();
    expect(() => validateCanonicalResolutionRequest({ reference: {} as any, authorityId: "a", caseId: "c", officerId: "o", assignmentId: "x", purpose: "GENERAL_LOOKUP", requestedAttributes: ["ownerEmail"] })).toThrow();
  });
});
