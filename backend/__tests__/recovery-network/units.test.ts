/** Unit tests: beacon protocol vectors, key protection, typed identifiers, geo, risk and transactions. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  beaconToken, epochOf, normaliseObservedToken, SIMTRACE_BEACON_SERVICE_UUID, tokenIndexDigest, tokenToUuid,
} from "../../src/services/recoveryNetwork/beaconProtocol.js";
import { EnvelopeKeyProvider, loadBeaconKeyProvider } from "../../src/services/recoveryNetwork/keyProvider.js";
import { geohash, geohashCentre, distanceMetres } from "../../src/services/recoveryNetwork/geo.js";
import { validateTypedIdentifier } from "../../src/services/deviceIdentifier.service.js";
import { assessObservation } from "../../src/services/deviceDetectionRisk.service.js";
import { defaultRecoveryNetworkConfig } from "../../src/services/recoveryNetwork/context.js";
import { resetTransactionSupportCache, transactionSupport } from "../../src/services/recoveryNetwork/transactions.js";

const VECTORS_PATH = path.resolve(__dirname, "../../../docs/recovery-network/beacon-test-vectors.json");

describe("SIMTRACE-BEACON-V1 protocol", () => {
  const vectors = JSON.parse(fs.readFileSync(VECTORS_PATH, "utf8"));

  it.each(vectors.vectors as Array<{ secretHex: string; keyVersion: number; unixSeconds: number; rotationPeriodSeconds: number; epoch: number; tokenHex: string; serviceUuid: string }>)(
    "reproduces the shared vector for epoch $epoch (consumed identically by the mobile app)", (v) => {
      expect(epochOf(v.unixSeconds * 1000, v.rotationPeriodSeconds)).toBe(v.epoch);
      expect(beaconToken(Buffer.from(v.secretHex, "hex"), v.keyVersion, v.epoch)).toBe(v.tokenHex);
      expect(tokenToUuid(v.tokenHex)).toBe(v.serviceUuid);
    });

  it("normalises observed UUIDs, rejects raw identifiers and the marker UUID", () => {
    const token = (vectors.vectors[0] as any).tokenHex;
    expect(normaliseObservedToken(tokenToUuid(token).toUpperCase())).toBe(token);
    expect(normaliseObservedToken("356938035643809")).toBeNull();
    expect(normaliseObservedToken(SIMTRACE_BEACON_SERVICE_UUID)).toBeNull();
    expect(normaliseObservedToken(42)).toBeNull();
  });

  it("indexes tokens only under a keyed digest", () => {
    const token = "00112233445566778899aabbccddeeff";
    const a = tokenIndexDigest(Buffer.alloc(32, 1), token);
    const b = tokenIndexDigest(Buffer.alloc(32, 2), token);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(a).not.toBe(b);
    expect(a).not.toContain(token);
  });
});

describe("beacon key protection", () => {
  const kek = Buffer.alloc(32, 7);

  it("wraps with AES-256-GCM bound to associated data", () => {
    const provider = new EnvelopeKeyProvider(kek);
    const secret = Buffer.alloc(32, 9);
    const wrapped = provider.wrap(secret, "cred-1:device-1:1");
    expect(Buffer.from(wrapped.ciphertext, "base64").equals(secret)).toBe(false);
    expect(provider.unwrap(wrapped, "cred-1:device-1:1").equals(secret)).toBe(true);
    expect(() => provider.unwrap(wrapped, "cred-2:device-1:1")).toThrow();
    expect(() => new EnvelopeKeyProvider(Buffer.alloc(32, 8)).unwrap(wrapped, "cred-1:device-1:1")).toThrow(/different key-encryption key/);
  });

  it("fails closed in production unless the KEK comes from a mounted secret file", () => {
    expect(() => loadBeaconKeyProvider({ NODE_ENV: "production", RECOVERY_BEACON_KEK: kek.toString("hex") } as any)).toThrow(/not configured/);
    expect(() => loadBeaconKeyProvider({ NODE_ENV: "production" } as any)).toThrow(/not configured/);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kek-")), "kek");
    fs.writeFileSync(file, kek.toString("hex"));
    expect(loadBeaconKeyProvider({ NODE_ENV: "production", RECOVERY_BEACON_KEK_FILE: file } as any).kekId).toMatch(/^kek_[0-9a-f]{16}$/);
    fs.writeFileSync(file, "short");
    expect(() => loadBeaconKeyProvider({ NODE_ENV: "production", RECOVERY_BEACON_KEK_FILE: file } as any)).toThrow(/64 hexadecimal/);
    expect(loadBeaconKeyProvider({ NODE_ENV: "test", RECOVERY_BEACON_KEK: kek.toString("hex") } as any).kekId).toBeTruthy();
  });
});

describe("typed identifier validation", () => {
  it.each([
    ["imei1", "490154203237518", true],
    ["imei1", "490154203237519", false],
    ["imei2", "111111111111111", false],
    ["imei1", "35693803564380", false],
    ["eid", "89049032004008882600017186271605", true],
    ["eid", "89049032004008882600017186271606", false],
    ["serial_number", "C02XL0GTJGH5", true],
    ["serial_number", "AAAA", false],
    ["serial_number", "ab$", false],
    ["meid", "A0000000002329", true],
    ["meid", "XYZ", false],
    ["manufacturer_id", "SM-A556E", true],
  ] as const)("%s %s → %s", (type, value, valid) => {
    expect(validateTypedIdentifier(type, value).valid).toBe(valid);
  });

  it("masks and never echoes the full value", () => {
    const result = validateTypedIdentifier("imei1", "4901-5420-3237-518");
    expect(result).toMatchObject({ valid: true, normalized: "490154203237518", masked: "•••••••••••7518" });
  });
});

describe("geo helpers", () => {
  it("matches the reference geohash vector and round-trips cell centres", () => {
    expect(geohash(57.64911, 10.40744, 11)).toBe("u4pruydqqvj");
    const centre = geohashCentre(geohash(-1.2864, 36.8172, 7));
    expect(distanceMetres(centre, { latitude: -1.2864, longitude: 36.8172 })).toBeLessThan(110);
  });
});

describe("risk assessment", () => {
  const config = defaultRecoveryNetworkConfig();
  const scanner = { userId: "participant", reputation: { score: 0.5 } } as any;
  const base = { observedAt: new Date("2026-12-01T09:00:00Z"), receivedAt: new Date("2026-12-01T09:00:05Z"), integrityVerified: true, scanner, caseOwnerId: "owner" };

  it("never lets one observation exceed the single-observation ceiling", () => {
    const result = assessObservation(config, { ...base, rssiDbm: -50, accuracyM: 5, location: { latitude: 1, longitude: 1 }, scanner: { ...scanner, reputation: { score: 1 } } });
    expect(result.weight).toBeLessThanOrEqual(0.7);
    expect(result.reject).toBeNull();
  });

  it("flags delayed uploads and weak signals and lowers their weight", () => {
    const strong = assessObservation(config, { ...base, rssiDbm: -60 });
    const weak = assessObservation(config, { ...base, rssiDbm: -99, receivedAt: new Date("2026-12-01T16:00:00Z") });
    expect(weak.flags).toEqual(expect.arrayContaining(["weak_signal", "delayed_upload"]));
    expect(weak.weight).toBeLessThan(strong.weight);
  });
});

describe("transaction support detection", () => {
  const connection = (hello: Record<string, unknown> | Error) => ({ db: { admin: () => ({ command: async () => { if (hello instanceof Error) throw hello; return hello; } }) } }) as any;

  it("uses transactions on replica sets and sharded clusters only", async () => {
    resetTransactionSupportCache();
    expect(await transactionSupport(connection({ setName: "rs0", isWritablePrimary: true }))).toBe(true);
    resetTransactionSupportCache();
    expect(await transactionSupport(connection({ msg: "isdbgrid" }))).toBe(true);
    resetTransactionSupportCache();
    expect(await transactionSupport(connection({ isWritablePrimary: true }))).toBe(false);
    resetTransactionSupportCache();
    expect(await transactionSupport(connection(new Error("down")))).toBe(false);
    resetTransactionSupportCache();
  });
});

describe("legacy retirement planning (migration 0004)", async () => {
  const { planArchiveRow } = await import("../../migrations/recovery-network/0004-identifier-protection-and-legacy-retirement.js");
  const { parseMode, runMigration } = await import("../../migrations/recovery-network/lib.js");
  const hash = (imei: string) => `h(${imei})`;
  const now = new Date("2026-12-01T00:00:00Z");

  it("archives only the keyed hash and mask, never the raw IMEI", () => {
    const row = planArchiveRow({ source: "sightings", legacy: { _id: "s1", imei: "490154203237518", location: "Near the stage" }, device: null, activeCaseId: null, hash, now });
    expect(row.imeiHash).toBe("h(490154203237518)");
    expect(row.imeiMasked).not.toBe("490154203237518");
    expect(JSON.stringify({ ...row, imeiHash: null })).not.toContain("490154203237518");
    expect(row.disposition).toBe("unresolvable");
    expect(row.restrictedLocationText).toBe("Near the stage");
    expect(row.provenance.contentDigest).toMatch(/^[a-f0-9]{64}$/);
  });

  it("classifies linked, owner-action and invalid legacy records without creating cases", () => {
    const base = { source: "recoverycases" as const, hash, now };
    expect(planArchiveRow({ ...base, legacy: { _id: "c1", imei: "356938035643809" }, device: { id: "d", ownerId: "u", verified: true }, activeCaseId: "case-1" }).disposition).toBe("linked_to_canonical_case");
    expect(planArchiveRow({ ...base, legacy: { _id: "c2", imei: "356938035643809" }, device: { id: "d", ownerId: "u", verified: true }, activeCaseId: null }).disposition).toBe("owner_action_required");
    expect(planArchiveRow({ ...base, legacy: { _id: "c3", imei: "356938035643809" }, device: { id: "d", ownerId: "u", verified: false }, activeCaseId: null }).disposition).toBe("unresolvable");
    const invalid = planArchiveRow({ ...base, legacy: { _id: "c4", imei: "not-an-imei" }, device: null, activeCaseId: null });
    expect(invalid).toMatchObject({ disposition: "invalid_identifier", imeiHash: null, imeiMasked: null, restrictedLocationText: null });
  });

  it("defaults to a dry run and refuses --apply without a confirmed backup", async () => {
    expect(parseMode([]).mode).toBe("dry-run");
    expect(parseMode(["--apply", "--backup-confirmed=snap-1"])).toMatchObject({ mode: "apply", backupLabel: "snap-1" });
    expect(parseMode(["--apply", "--rollback"]).mode).toBe("rollback");
    await expect(runMigration("unit", async () => undefined, ["--apply"])).rejects.toThrow(/backup-confirmed/);
  });
});

describe("institutional recovery sources (workstream H) fail closed", async () => {
  const { INSTITUTIONAL_SOURCE_REGISTRY, assertInstitutionalSourceActive, isInstitutionalSourceActive, missingGates } = await import("../../src/services/recoveryNetwork/institutionalSources.js");
  const fullGates = { partnerApprovalRef: "AGR-1", legalAuthorityRef: "DPIA-7", credentialsProvisionedRef: "KEY-3", signedTestEvidenceRef: "TEST-9", releaseApprovalRef: "CHG-2" };

  it("ships with no active institutional source", () => {
    expect(INSTITUTIONAL_SOURCE_REGISTRY).toHaveLength(0);
    for (const kind of ["telecom_network_observation", "insurer_claim_status", "law_enforcement_custody"] as const) {
      expect(isInstitutionalSourceActive(kind, "any-partner")).toBe(false);
      expect(() => assertInstitutionalSourceActive(kind, "any-partner")).toThrow(/not active/);
    }
  });

  it("requires every activation gate, and only for the named partner and kind", () => {
    const partial = [{ kind: "telecom_network_observation" as const, partnerId: "telco-a", gates: { ...fullGates, signedTestEvidenceRef: null } }];
    expect(missingGates(partial[0].gates)).toEqual(["signedTestEvidenceRef"]);
    expect(isInstitutionalSourceActive("telecom_network_observation", "telco-a", partial)).toBe(false);
    const complete = [{ kind: "telecom_network_observation" as const, partnerId: "telco-a", gates: fullGates }];
    expect(isInstitutionalSourceActive("telecom_network_observation", "telco-a", complete)).toBe(true);
    expect(isInstitutionalSourceActive("telecom_network_observation", "telco-b", complete)).toBe(false);
    expect(isInstitutionalSourceActive("insurer_claim_status", "telco-a", complete)).toBe(false);
  });
});
