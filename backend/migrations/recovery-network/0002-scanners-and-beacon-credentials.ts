/**
 * 0002 — Scanner registration, beacon credentials and the detection telemetry TTL correction.
 *
 * Creates `detection_scanners`, `device_beacon_credentials`, `beacon_token_index`. Replaces the
 * former 90-day TTL on `device_detection_observations.observedAt` (which could delete case
 * evidence) with the `telemetry_ttl` index on `telemetryExpiresAt`. Pre-existing observations
 * are reconciled: observations linked to a recovery case lose any TTL anchor; others receive a
 * 90-day anchor from observedAt so their retention is unchanged.
 * Rollback restores the original observedAt TTL index only when no case-linked observation exists.
 */
import { DetectionScanner } from "../../src/models/detectionScanner.model.js";
import { BeaconTokenIndex, DeviceBeaconCredential } from "../../src/models/deviceBeaconCredential.model.js";
import { DeviceDetectionObservation } from "../../src/models/deviceDetectionObservation.model.js";
import { collectionExists, countIfExists, duplicateValues, isMain, runMigration, verifyIndexes } from "./lib.js";

export const ID = "recovery-network-0002-scanners-beacons";
const LEGACY_TTL = "observedAt_1";
const NINETY_DAYS_MS = 90 * 86400 * 1000;

export function migrate0002(argv?: string[]) {
  return runMigration(ID, async (ctx) => {
    const observations = "device_detection_observations";
    const indexes = (await collectionExists(ctx.db, observations)) ? await ctx.db.collection(observations).indexes() : [];
    ctx.report.preAudit = {
      observations: await countIfExists(ctx.db, observations),
      caseLinkedObservations: await countIfExists(ctx.db, observations, { recoveryCaseId: { $exists: true, $ne: null } }),
      legacyObservedAtTtl: indexes.some((index) => index.name === LEGACY_TTL && index.expireAfterSeconds !== undefined),
      duplicateActiveCredentials: await duplicateValues(ctx.db, "device_beacon_credentials", "deviceId", { status: "active" }),
      duplicateLiveScannerInstallations: await duplicateValues(ctx.db, "detection_scanners", "installationId", { status: { $in: ["active", "suspended"] } }),
    };
    if (ctx.mode === "rollback") {
      for (const model of [DetectionScanner, DeviceBeaconCredential, BeaconTokenIndex]) {
        const count = await countIfExists(ctx.db, model.collection.collectionName);
        if (count === 0 && ctx.flags.has("--drop-empty")) await model.collection.drop().catch(() => undefined);
        else await model.collection.dropIndexes().catch(() => undefined);
        ctx.log(`${model.collection.collectionName}: rolled back (${count} documents retained)`);
      }
      if ((ctx.report.preAudit as any).caseLinkedObservations > 0) {
        ctx.log("case-linked observations exist: the observedAt TTL is NOT restored because it would delete case evidence");
        ctx.report.ttlRestored = false;
        return;
      }
      await ctx.db.collection(observations).dropIndex("telemetry_ttl").catch(() => undefined);
      await ctx.db.collection(observations).createIndex({ observedAt: 1 }, { name: LEGACY_TTL, expireAfterSeconds: 90 * 86400 });
      ctx.report.ttlRestored = true;
      return;
    }
    if (ctx.mode === "dry-run") {
      ctx.report.plan = {
        createCollections: ["detection_scanners", "device_beacon_credentials", "beacon_token_index"],
        dropIndex: (ctx.report.preAudit as any).legacyObservedAtTtl ? `${observations}.${LEGACY_TTL}` : null,
        anchorUnlinkedObservations: await countIfExists(ctx.db, observations, { recoveryCaseId: { $in: [null] }, telemetryExpiresAt: { $exists: false } }),
      };
      return;
    }
    const pre = ctx.report.preAudit as any;
    if (pre.duplicateActiveCredentials.length || pre.duplicateLiveScannerInstallations.length) throw new Error("Duplicates must be reconciled before unique indexes can be created.");
    for (const model of [DetectionScanner, DeviceBeaconCredential, BeaconTokenIndex]) {
      await model.createCollection().catch(() => undefined);
      await model.createIndexes();
    }
    await DeviceDetectionObservation.createCollection().catch(() => undefined);
    // Order matters: anchor/unanchor documents BEFORE replacing the TTL so no evidence is exposed.
    const unlinked = await ctx.db.collection(observations).find({ recoveryCaseId: { $in: [null] }, telemetryExpiresAt: { $exists: false } }, { projection: { observedAt: 1 } }).toArray();
    for (const doc of unlinked) {
      await ctx.db.collection(observations).updateOne({ _id: doc._id }, { $set: { telemetryExpiresAt: new Date(new Date(doc.observedAt).getTime() + NINETY_DAYS_MS) } });
    }
    const linked = await ctx.db.collection(observations).updateMany({ recoveryCaseId: { $exists: true, $ne: null } }, { $unset: { telemetryExpiresAt: "" } });
    if (pre.legacyObservedAtTtl) await ctx.db.collection(observations).dropIndex(LEGACY_TTL);
    await DeviceDetectionObservation.createIndexes();
    ctx.report.reconciled = { anchoredUnlinked: unlinked.length, unanchoredCaseLinked: linked.modifiedCount, droppedLegacyTtl: pre.legacyObservedAtTtl };
    const after = await ctx.db.collection(observations).indexes();
    ctx.report.postAudit = [
      await verifyIndexes(ctx.db, "detection_scanners", ["installationId_1", "userId_1", "status_1", "expiresAt_1"]),
      await verifyIndexes(ctx.db, "device_beacon_credentials", ["deviceId_1_keyVersion_1", "one_active_credential_per_device"]),
      await verifyIndexes(ctx.db, "beacon_token_index", ["expiresAt_1"]),
      await verifyIndexes(ctx.db, observations, ["telemetry_ttl"]),
      { observedAtTtlRemaining: after.some((index) => index.name === LEGACY_TTL) },
    ];
  }, argv);
}

if (isMain(import.meta.url)) migrate0002().catch((error) => { console.error(error); process.exit(1); });
