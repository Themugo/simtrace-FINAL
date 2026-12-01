/**
 * MongoDB integration checks for the recovery network (replica set, real indexes).
 *
 * Requires a MongoDB binary via mongodb-memory-server. It runs in GitHub Actions; in sandboxes
 * where the binary download is blocked the suite fails at startup (environment, not code).
 */
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Device } from "../../src/models/device.model.js";
import { LostDeviceReport } from "../../src/models/lostDeviceReport.model.js";
import { DeviceDetectionObservation } from "../../src/models/deviceDetectionObservation.model.js";
import { RecoverySighting } from "../../src/models/recoverySighting.model.js";
import { DeviceBeaconCredential, BeaconTokenIndex } from "../../src/models/deviceBeaconCredential.model.js";
import { DeviceRecoveryProfile } from "../../src/models/deviceRecoveryProfile.model.js";
import { DetectionScanner } from "../../src/models/detectionScanner.model.js";
import { MongooseCollection } from "../../src/services/enrollment/store.js";
import { resetTransactionSupportCache, transactionSupport, withRecoveryTransaction } from "../../src/services/recoveryNetwork/transactions.js";

describe("recovery network on MongoDB (replica set)", () => {
  let replSet: MongoMemoryReplSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replSet.getUri());
    for (const model of [Device, LostDeviceReport, DeviceDetectionObservation, RecoverySighting, DeviceBeaconCredential, BeaconTokenIndex, DeviceRecoveryProfile, DetectionScanner]) {
      await (model as mongoose.Model<any>).syncIndexes();
    }
    resetTransactionSupportCache();
  });
  afterAll(async () => { await mongoose.disconnect(); await replSet?.stop(); });

  it("detects transaction support on a replica set", async () => {
    expect(await transactionSupport()).toBe(true);
  });

  it("commits the loss report and device state together, or neither", async () => {
    const ownerId = new Types.ObjectId();
    const device = await Device.create({ imei: `35693803564${Math.floor(Math.random() * 9000 + 1000)}`, owner: ownerId, status: "suspended", ownershipVerificationStatus: "verified" });
    await expect(withRecoveryTransaction(async (session) => {
      await LostDeviceReport.create([{
        caseReference: `STR-TXN-${new Types.ObjectId()}`, deviceId: device._id, reporterId: ownerId, verifiedOwnerId: ownerId,
        classification: "lost", description: "Transaction rollback check", previousDeviceStatus: device.status,
      }], { session: session! });
      const updated = await Device.updateOne({ _id: device._id, status: { $in: ["active", "recovered"] } }, { $set: { status: "lost" } }, { session: session! });
      if (!updated.modifiedCount) throw new Error("DEVICE_STATE_CHANGED");
    })).rejects.toThrow("DEVICE_STATE_CHANGED");
    expect(await LostDeviceReport.countDocuments({ deviceId: device._id })).toBe(0);

    await Device.updateOne({ _id: device._id }, { $set: { status: "active" } });
    const { transactional } = await withRecoveryTransaction(async (session) => {
      await LostDeviceReport.create([{
        caseReference: `STR-TXN-${new Types.ObjectId()}`, deviceId: device._id, reporterId: ownerId, verifiedOwnerId: ownerId,
        classification: "lost", description: "Transaction commit check", previousDeviceStatus: "active",
      }], { session: session! });
      await Device.updateOne({ _id: device._id, status: "active" }, { $set: { status: "lost" } }, { session: session! });
    });
    expect(transactional).toBe(true);
    expect(await LostDeviceReport.countDocuments({ deviceId: device._id })).toBe(1);
    expect((await Device.findById(device._id))!.status).toBe("lost");
  });

  it("keeps the telemetry TTL off case evidence and has no TTL on sightings", async () => {
    const observationIndexes = await DeviceDetectionObservation.collection.indexes();
    const ttl = observationIndexes.filter((index) => index.expireAfterSeconds !== undefined);
    expect(ttl.map((index) => Object.keys(index.key))).toEqual([["telemetryExpiresAt"]]);
    const sightingIndexes = await RecoverySighting.collection.indexes();
    expect(sightingIndexes.some((index) => index.expireAfterSeconds !== undefined)).toBe(false);
  });

  it("hides wrapped beacon secrets unless explicitly selected and enforces one active credential per device", async () => {
    const credentials = new MongooseCollection<any>(DeviceBeaconCredential);
    const deviceId = new Types.ObjectId().toHexString();
    const base = {
      deviceId, ownerId: "owner", installationId: "00000000-0000-4000-8000-000000000001", algorithm: "SIMTRACE-BEACON-V1", rotationPeriodSeconds: 900,
      wrappedSecret: { ciphertext: "Y2lwaGVy", iv: "aXY=", tag: "dGFn", kekId: "kek_0000000000000000" },
      status: "active", issuedAt: new Date(), expiresAt: new Date(Date.now() + 86400_000), createdAt: new Date(), updatedAt: new Date(),
    };
    await credentials.insertOne({ _id: "cred-1", keyVersion: 1, ...base });
    expect((await credentials.findOne({ _id: "cred-1" }))!.wrappedSecret).toBeUndefined();
    expect((await credentials.findOne({ _id: "cred-1" }, { select: "+wrappedSecret" }))!.wrappedSecret.kekId).toBe("kek_0000000000000000");
    await expect(credentials.insertOne({ _id: "cred-2", keyVersion: 2, ...base })).rejects.toMatchObject({ code: 11000 });
    expect(await credentials.deleteMany({ deviceId })).toBe(1);
  });
});

describe("recovery-network migrations 0001–0004 (replica set)", () => {
  let replSet: MongoMemoryReplSet;
  beforeAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.disconnect();
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replSet.getUri());
  });
  afterAll(async () => { await mongoose.disconnect(); await replSet?.stop(); });

  it("refuses --apply without a confirmed backup and writes nothing on dry run", async () => {
    const { migrate0001 } = await import("../../migrations/recovery-network/0001-canonical-recovery-profiles.js");
    await expect(migrate0001(["--apply"])).rejects.toThrow(/backup-confirmed/);
    const report = await migrate0001([]);
    expect(report.mode).toBe("dry-run");
    expect(await mongoose.connection.db!.collection("schema_migrations").countDocuments()).toBe(0);
  });

  it("replaces the evidence-deleting TTL, reconciles observations and records the migration", async () => {
    const db = mongoose.connection.db!;
    const observations = db.collection("device_detection_observations");
    await observations.createIndex({ observedAt: 1 }, { name: "observedAt_1", expireAfterSeconds: 90 * 86400 });
    await observations.insertMany([
      { _id: "o-linked" as any, observedAt: new Date(), recoveryCaseId: new Types.ObjectId().toHexString() },
      { _id: "o-free" as any, observedAt: new Date("2026-11-01T00:00:00Z") },
    ]);
    const { migrate0002 } = await import("../../migrations/recovery-network/0002-scanners-and-beacon-credentials.js");
    const report = await migrate0002(["--apply", "--backup-confirmed=test-snapshot"]);
    const names = (await observations.indexes()).map((index) => index.name);
    expect(names).toContain("telemetry_ttl");
    expect(names).not.toContain("observedAt_1");
    expect(await observations.findOne({ _id: "o-linked" as any })).not.toHaveProperty("telemetryExpiresAt");
    // Unlinked telemetry keeps its original retention: observedAt + 90 days.
    expect((await observations.findOne({ _id: "o-free" as any }))!.telemetryExpiresAt).toEqual(new Date(Date.parse("2026-11-01T00:00:00Z") + 90 * 86400 * 1000));
    expect(report.reconciled).toMatchObject({ anchoredUnlinked: 1, unanchoredCaseLinked: 0, droppedLegacyTtl: true });
    expect(await db.collection("schema_migrations").countDocuments({ migration: "recovery-network-0002-scanners-beacons" })).toBe(1);
    // Rollback must not restore a TTL that would delete case evidence.
    const rollback = await migrate0002(["--rollback"]);
    expect(rollback.ttlRestored).toBe(false);
  });

  it("archives legacy records with keyed hashes only, then redacts raw IMEIs", async () => {
    process.env.DEVICE_IDENTIFIER_HMAC_KEY ||= "test-device-identifier-hmac-key-32chars-minimum";
    const db = mongoose.connection.db!;
    await db.collection("sightings").insertMany([{ imei: "490154203237518", location: "Near the bus stage", createdAt: new Date() }, { imei: "not-an-imei", location: "x" }]);
    await db.collection("recoverycases").insertOne({ imei: "356938035643809", status: "open", recoveryFee: 5000 });
    const { migrate0001 } = await import("../../migrations/recovery-network/0001-canonical-recovery-profiles.js");
    const { migrate0003 } = await import("../../migrations/recovery-network/0003-durable-recovery-sightings.js");
    const { migrate0004 } = await import("../../migrations/recovery-network/0004-identifier-protection-and-legacy-retirement.js");
    await migrate0001(["--apply", "--backup-confirmed=test-snapshot"]);
    await migrate0003(["--apply", "--backup-confirmed=test-snapshot"]);
    const archived = await migrate0004(["--apply", "--backup-confirmed=test-snapshot"]);
    expect(archived.postAudit).toMatchObject({ archiveRows: 3, archiveRowsWithRawImei: 0, legacyRawImeiRemaining: 2 });
    const archive = JSON.stringify(await db.collection("legacy_recovery_archive").find({}).toArray());
    expect(archive).not.toContain("490154203237518");
    expect(archive).not.toContain("356938035643809");
    const redacted = await migrate0004(["--apply", "--redact-legacy-raw", "--backup-confirmed=test-snapshot"]);
    expect(redacted.postAudit).toMatchObject({ legacyRawImeiRemaining: 0, archiveRows: 3 });
    const rollback = await migrate0004(["--rollback"]);
    expect(rollback.rollback).toMatchObject({ archiveRowsRemoved: 3 });
  });
});
