/** Mobile protocol helpers (crypto-js) must match the backend byte-for-byte. Native signing is not exercised here. */
// @vitest-environment node
import crypto from "node:crypto";
import { describe, it, expect } from "vitest";
import { canonicalRequest, keyIdFromSpki, proofOfPossessionPayload } from "../../mobile/src/services/installationProtocol";
import { canonicalRequest as serverCanonical, parseInstallationPublicKey, proofOfPossessionPayload as serverPop, verifyEs256 } from "../../backend/src/services/enrollment/crypto";

describe("mobile installation protocol ↔ backend", () => {
  it("derives the same key id and payloads; a DER signature over them verifies server-side", () => {
    const key = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const spki = (key.publicKey.export({ format: "der", type: "spki" }) as Buffer).toString("base64");
    const keyId = keyIdFromSpki(spki);
    expect(keyId).toBe(parseInstallationPublicKey(spki).keyId);
    expect(proofOfPossessionPayload("i", "attestation", "c", keyId)).toBe(serverPop({ installationId: "i", purpose: "attestation", challenge: "c", keyId }));
    const body = JSON.stringify({ identifierType: "imei1", value: "356938035643809" });
    const input = { method: "post", path: "/api/enrollment/consumer/identifiers", installationId: "i", keyId, timestamp: "1796107861725", nonce: "abcdefghijklmnopqrstuv" };
    const canonical = canonicalRequest({ ...input, body });
    expect(canonical).toBe(serverCanonical({ ...input, body: Buffer.from(body) }));
    // Android Keystore SHA256withECDSA / iOS ecdsaSignatureMessageX962SHA256 both emit DER, like this:
    const signature = crypto.sign("sha256", Buffer.from(canonical), { key: key.privateKey, dsaEncoding: "der" }).toString("base64");
    expect(verifyEs256(spki, canonical, signature)).toBe(true);
  });
});
