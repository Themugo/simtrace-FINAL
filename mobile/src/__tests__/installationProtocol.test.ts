/** The mobile protocol helpers must reproduce the server's published v1 vectors byte-for-byte. */
import { canonicalRequest, keyIdFromSpki, proofOfPossessionPayload } from "../services/installationProtocol";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const v = require("../../../docs/device-enrollment/protocol-test-vectors.json");

describe("installation protocol v1 (mobile)", () => {
  it("matches the server vectors", () => {
    const keyId = keyIdFromSpki(v.spki);
    expect(keyId).toBe(v.keyId);
    expect(proofOfPossessionPayload("3ad5de73-7e40-4f1c-9938-db21ad0be0e7", "installation_registration", "challenge-0123456789abcdef", keyId)).toBe(v.pop);
    expect(canonicalRequest({ method: "post", path: "/api/enrollment/consumer/identifiers", installationId: "3ad5de73-7e40-4f1c-9938-db21ad0be0e7", keyId, timestamp: "1796107861725", nonce: "abcdefghijklmnopqrstuv", body: v.body })).toBe(v.canonical);
  });
});
