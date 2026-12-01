/** Fixed SIMTRACE protocol v1 vectors shared with the web and mobile clients (docs/device-enrollment/protocol-test-vectors.json). */
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { canonicalRequest, parseInstallationPublicKey, proofOfPossessionPayload } from "../../src/services/enrollment/crypto.js";

const v = JSON.parse(readFileSync(new URL("../../../docs/device-enrollment/protocol-test-vectors.json", import.meta.url), "utf8"));

describe("protocol v1 test vectors (server)", () => {
  it("key id, proof-of-possession and canonical request match the published vectors", () => {
    const keyId = parseInstallationPublicKey(v.spki).keyId;
    expect(keyId).toBe(v.keyId);
    expect(proofOfPossessionPayload({ installationId: "3ad5de73-7e40-4f1c-9938-db21ad0be0e7", purpose: "installation_registration", challenge: "challenge-0123456789abcdef", keyId })).toBe(v.pop);
    expect(canonicalRequest({ method: "post", path: "/api/enrollment/consumer/identifiers", installationId: "3ad5de73-7e40-4f1c-9938-db21ad0be0e7", keyId, timestamp: "1796107861725", nonce: "abcdefghijklmnopqrstuv", body: Buffer.from(v.body) })).toBe(v.canonical);
  });
});
