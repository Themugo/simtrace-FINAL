/**
 * Web installation identity interoperability: the browser-side signing (WebCrypto,
 * P1363 → DER) and canonical request format must verify with the backend verifier.
 * Uses Node's WebCrypto implementation in place of the browser's (same API).
 */
// @vitest-environment node
import { describe, it, expect } from "vitest";
import { webcrypto } from "node:crypto";
import { canonicalRequest as webCanonical, exportPublicKey, p1363ToDer, proofOfPossessionPayload as webPop, signPayload } from "../enrollment/installationIdentity";
import { imeiFormatHint } from "../enrollment/api";
import { canonicalRequest as serverCanonical, parseInstallationPublicKey, proofOfPossessionPayload as serverPop, verifyEs256 } from "../../backend/src/services/enrollment/crypto";

if (!(globalThis as any).crypto?.subtle) (globalThis as any).crypto = webcrypto;

describe("web installation identity ↔ backend verifier", () => {
  it("non-extractable WebCrypto key: signatures (converted to DER) verify on the server", async () => {
    const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
    await expect(crypto.subtle.exportKey("pkcs8", keyPair.privateKey)).rejects.toBeTruthy(); // private key is not exportable
    const { spkiBase64, keyId } = await exportPublicKey(keyPair);
    const parsed = parseInstallationPublicKey(spkiBase64);
    expect(parsed.keyId).toBe(keyId);
    const pop = webPop("inst-1", "installation_registration", "challenge-abc", keyId);
    expect(pop).toBe(serverPop({ installationId: "inst-1", purpose: "installation_registration", challenge: "challenge-abc", keyId }));
    for (let i = 0; i < 20; i += 1) {
      const signature = await signPayload(keyPair, `${pop}:${i}`);
      expect(verifyEs256(parsed.keyObject, `${pop}:${i}`, signature)).toBe(true);
    }
  });

  it("canonical request format is byte-identical to the server's", async () => {
    const body = JSON.stringify({ items: [{ capability: "camera" }] });
    const input = { method: "put", path: "/api/enrollment/consumer/capabilities", installationId: "i", keyId: "k", timestamp: "1796107861725", nonce: "n".repeat(24) };
    expect(await webCanonical({ ...input, body })).toBe(serverCanonical({ ...input, body: Buffer.from(body) }));
    expect(await webCanonical({ ...input, body: "" })).toBe(serverCanonical({ ...input, body: undefined }));
  });

  it("DER conversion handles high-bit and leading-zero integers", () => {
    const sig = new Uint8Array(64); sig[0] = 0x80; sig[32] = 0x00; sig[33] = 0x01;
    const der = p1363ToDer(sig);
    expect(der[0]).toBe(0x30);
    expect(der[2]).toBe(0x02);
    expect(der[3]).toBe(33); // r padded with 0x00
    expect(() => p1363ToDer(new Uint8Array(10))).toThrow();
  });

  it("client IMEI hint is advisory and matches Luhn", () => {
    expect(imeiFormatHint("356938035643809").ok).toBe(true);
    expect(imeiFormatHint("356938035643808").ok).toBe(false);
    expect(imeiFormatHint("3569").message).toBe("4/15 digits");
  });
});
