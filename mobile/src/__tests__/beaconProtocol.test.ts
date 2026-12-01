/** The device's beacon tokens must reproduce the shared SIMTRACE-BEACON-V1 vectors byte-for-byte. */
import { beaconToken, tokenFromAdvertisement, SIMTRACE_BEACON_LOCAL_NAME, epochOf, msUntilNextEpoch, parseSecret, SIMTRACE_BEACON_SERVICE_UUID, tokenFromServiceUuids, tokenToUuid } from "../services/recoveryNetwork/beaconProtocol";
import CryptoJS from "crypto-js";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const v = require("../../../docs/recovery-network/beacon-test-vectors.json");

describe("SIMTRACE-BEACON-V1 (mobile)", () => {
  it("matches every shared vector", () => {
    expect(v.vectors.length).toBeGreaterThan(1);
    expect(v.markerServiceUuid).toBe(SIMTRACE_BEACON_SERVICE_UUID);
    for (const vector of v.vectors) {
      const epoch = epochOf(vector.unixSeconds * 1000, vector.rotationPeriodSeconds);
      expect(epoch).toBe(vector.epoch);
      const token = beaconToken(parseSecret(vector.secretHex, "hex"), vector.keyVersion, epoch);
      expect(token).toBe(vector.tokenHex);
      expect(tokenToUuid(token)).toBe(vector.serviceUuid);
    }
  });

  it("accepts the server's base64url secret encoding", () => {
    const hex = v.vectors[0].secretHex as string;
    const b64url = CryptoJS.enc.Base64.stringify(CryptoJS.enc.Hex.parse(hex)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(beaconToken(parseSecret(b64url), 1, v.vectors[0].epoch)).toBe(v.vectors[0].tokenHex);
    expect(() => parseSecret("c2hvcnQ")).toThrow(/32 bytes/);
  });

  it("rotates on global epoch boundaries", () => {
    expect(msUntilNextEpoch(900_000 * 7 + 1, 900)).toBe(899_999);
    expect(msUntilNextEpoch(900_000 * 7, 900)).toBe(900_000);
  });

  it("extracts a token only from a SIMTRACE advertisement", () => {
    const token = v.vectors[0].tokenHex as string;
    expect(tokenFromServiceUuids([SIMTRACE_BEACON_SERVICE_UUID.toUpperCase(), tokenToUuid(token)])).toBe(token);
    expect(tokenFromServiceUuids([tokenToUuid(token)])).toBeNull();
    expect(tokenFromServiceUuids([SIMTRACE_BEACON_SERVICE_UUID])).toBeNull();
    expect(tokenFromServiceUuids([SIMTRACE_BEACON_SERVICE_UUID, tokenToUuid(token), "0000180f-0000-1000-8000-00805f9b34fb"])).toBe(token);
    expect(tokenFromServiceUuids([SIMTRACE_BEACON_SERVICE_UUID, tokenToUuid(token), "11111111-2222-4333-8444-555555555555"])).toBeNull();
    expect(tokenFromServiceUuids(null)).toBeNull();
  });

  it("recognises the compact iOS form only with the SIMTRACE local name", () => {
    const token = v.vectors[1].tokenHex as string;
    expect(tokenFromAdvertisement({ serviceUuids: [tokenToUuid(token)], localName: SIMTRACE_BEACON_LOCAL_NAME })).toBe(token);
    expect(tokenFromAdvertisement({ serviceUuids: [tokenToUuid(token)], localName: "Headphones" })).toBeNull();
    expect(tokenFromAdvertisement({ serviceUuids: [SIMTRACE_BEACON_SERVICE_UUID, tokenToUuid(token)], localName: null })).toBe(token);
  });
});
