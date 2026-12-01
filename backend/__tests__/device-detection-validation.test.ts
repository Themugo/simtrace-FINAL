import { describe, expect, it } from "vitest";
import { validateDetectionSubmission, type DetectionSubmission, type TrustedScanner } from "../src/services/deviceDetection.service.js";

const scanner: TrustedScanner = {
  scannerId: "scanner-field-001",
  enabled: true,
  allowedSources: ["ble_beacon", "field_scanner"],
  integrityVerified: true,
};
const base: DetectionSubmission = {
  eventRef: "event-00000001",
  scannerId: "scanner-field-001",
  source: "ble_beacon",
  observedIdentifierHash: "a".repeat(64),
  identifierScheme: "rotating_beacon",
  observedAt: new Date("2026-11-30T10:00:00.000Z"),
};

describe("device detection submission validation", () => {
  it("accepts a fresh, authorised, privacy-preserving observation", () => {
    const result = validateDetectionSubmission(base, scanner, new Date("2026-11-30T10:01:00.000Z"));
    expect(result.ok).toBe(true);
  });

  it("rejects a disabled or mismatched scanner", () => {
    const result = validateDetectionSubmission(base, { ...scanner, enabled: false });
    expect(result).toMatchObject({ ok: false, code: "SCANNER_NOT_AUTHORIZED" });
  });

  it("rejects a source the scanner is not authorised to submit", () => {
    const result = validateDetectionSubmission({ ...base, source: "operator_network" }, scanner);
    expect(result).toMatchObject({ ok: false, code: "SOURCE_NOT_AUTHORIZED" });
  });

  it("rejects raw or malformed identifiers", () => {
    const result = validateDetectionSubmission({ ...base, observedIdentifierHash: "490154203237518" }, scanner);
    expect(result).toMatchObject({ ok: false, code: "RAW_OR_INVALID_IDENTIFIER" });
  });

  it("rejects stale or future-dated observations", () => {
    const stale = validateDetectionSubmission({ ...base, observedAt: new Date("2026-11-28T00:00:00.000Z") }, scanner, new Date("2026-11-30T10:00:00.000Z"));
    const future = validateDetectionSubmission({ ...base, observedAt: new Date("2026-11-30T10:10:00.000Z") }, scanner, new Date("2026-11-30T10:00:00.000Z"));
    expect(stale).toMatchObject({ ok: false, code: "OBSERVATION_TIME_OUT_OF_RANGE" });
    expect(future).toMatchObject({ ok: false, code: "OBSERVATION_TIME_OUT_OF_RANGE" });
  });

  it("rejects partial and out-of-range coordinates", () => {
    const now = new Date("2026-11-30T10:01:00.000Z");
    const partial = validateDetectionSubmission({ ...base, latitude: 1.2 }, scanner, now);
    const invalid = validateDetectionSubmission({ ...base, latitude: 91, longitude: 37 }, scanner, now);
    expect(partial).toMatchObject({ ok: false, code: "INCOMPLETE_COORDINATES" });
    expect(invalid).toMatchObject({ ok: false, code: "INVALID_COORDINATES" });
  });

  it("accepts valid coordinates and bounded signal metadata", () => {
    const result = validateDetectionSubmission({
      ...base, latitude: -1.2864, longitude: 36.8172, horizontalAccuracyM: 18, rssiDbm: -72, rangingDistanceM: 4.2,
    }, scanner, new Date("2026-11-30T10:01:00.000Z"));
    expect(result.ok).toBe(true);
  });
});
