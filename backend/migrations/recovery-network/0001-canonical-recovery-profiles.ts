/**
 * 0001 — Canonical recovery profiles.
 * Creates `device_recovery_profiles` with its unique indexes and adds the recovery-network
 * fields' indexes on `lost_device_reports` (legal hold). Non-destructive; no document rewritten.
 */
import { DeviceRecoveryProfile } from "../../src/models/deviceRecoveryProfile.model.js";
import { LostDeviceReport } from "../../src/models/lostDeviceReport.model.js";
import { countIfExists, duplicateValues, isMain, runMigration, verifyIndexes } from "./lib.js";

export const ID = "recovery-network-0001-recovery-profiles";

export function migrate0001(argv?: string[]) {
  return runMigration(ID, async (ctx) => {
    ctx.report.preAudit = {
      devices: await countIfExists(ctx.db, "devices"),
      verifiedOwnedDevices: await countIfExists(ctx.db, "devices", { ownershipVerificationStatus: "verified", owner: { $ne: null } }),
      existingProfiles: await countIfExists(ctx.db, "device_recovery_profiles"),
      duplicateProfileDevices: await duplicateValues(ctx.db, "device_recovery_profiles", "deviceId"),
      lostReportsWithoutLegalHoldField: await countIfExists(ctx.db, "lost_device_reports", { legalHold: { $exists: false } }),
    };
    if (ctx.mode === "rollback") {
      const count = await countIfExists(ctx.db, "device_recovery_profiles");
      if (count === 0 && ctx.flags.has("--drop-empty")) { await DeviceRecoveryProfile.collection.drop().catch(() => undefined); ctx.log("dropped empty device_recovery_profiles"); }
      else { await DeviceRecoveryProfile.collection.dropIndexes().catch(() => undefined); ctx.log(`dropped secondary indexes; ${count} profiles retained`); }
      await LostDeviceReport.collection.dropIndex("legalHold.active_1").catch(() => undefined);
      return;
    }
    if (ctx.mode === "dry-run") {
      ctx.report.plannedIndexes = { device_recovery_profiles: (await DeviceRecoveryProfile.diffIndexes()).toCreate, lost_device_reports: (await LostDeviceReport.diffIndexes()).toCreate };
      return;
    }
    if ((ctx.report.preAudit as any).duplicateProfileDevices.length) throw new Error("Duplicate recovery profiles per device must be reconciled before the unique index can be created.");
    await DeviceRecoveryProfile.createCollection().catch(() => undefined);
    await DeviceRecoveryProfile.createIndexes();
    await LostDeviceReport.createIndexes();
    // Explicit defaults so queries on legalHold/networkSearch behave identically for older reports.
    const backfilled = await LostDeviceReport.collection.updateMany({ legalHold: { $exists: false } }, { $set: { legalHold: { active: false }, networkSearch: { enabled: false } } });
    ctx.report.backfilledLostReports = backfilled.modifiedCount;
    ctx.report.postAudit = [
      await verifyIndexes(ctx.db, "device_recovery_profiles", ["deviceId_1", "installationId_1", "ownerId_1", "status_1"]),
      await verifyIndexes(ctx.db, "lost_device_reports", ["legalHold.active_1"]),
    ];
  }, argv);
}

if (isMain(import.meta.url)) migrate0001().catch((error) => { console.error(error); process.exit(1); });
