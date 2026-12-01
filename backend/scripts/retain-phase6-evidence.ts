import mongoose from "mongoose";
import { Device } from "../src/models/device.model.js";
import { DeviceEvidence } from "../src/models/deviceEvidence.model.js";
import { DeviceDispute } from "../src/models/deviceDispute.model.js";
import { evidenceStorage } from "../src/services/deviceEvidenceStorage.service.js";
import { appendEvidenceCustodyEvent } from "../src/services/evidenceCustody.service.js";

const uri = process.env.MONGO_URI || process.env.DATABASE_URL;
if (!uri) throw new Error("MONGO_URI or DATABASE_URL is required");
const execute = process.argv.includes("--execute");
async function main() {
  await mongoose.connect(uri);
  const now = new Date();
  const candidates = await DeviceEvidence.find({ status: { $nin: ["deleted", "retention_pending"] }, legalHold: { $ne: true }, retentionUntil: { $lte: now } }).select("+providerObjectKey +sha256").limit(500);
  const eligible: Array<{ id: string; deviceId: string; status: string }> = [];
  for (const item of candidates) if (!(await DeviceDispute.exists({ deviceId: item.deviceId, active: true }))) eligible.push({ id: String(item._id), deviceId: String(item.deviceId), status: item.status });
  console.log(JSON.stringify({ mode: execute ? "EXECUTE" : "DRY_RUN", scanned: candidates.length, eligible: eligible.length, excludedForHoldOrActiveDisputes: true }, null, 2));
  if (!execute) return;

  let disposed = 0; let skipped = 0; let failed = 0;
  for (const candidate of eligible) {
    let claimed: any = null;
    let claimError = false;
    const session = await mongoose.startSession();
    try {
      // The device-level lock serializes retention against dispute creation; the evidence update serializes it against legal holds.
      await session.withTransaction(async () => {
        claimed = null;
        if (await DeviceDispute.exists({ deviceId: candidate.deviceId, active: true }).session(session)) return;
        const deviceLock = await Device.findOneAndUpdate(
          { _id: candidate.deviceId, securityHold: { $ne: true }, evidenceRetentionClaimId: { $exists: false } },
          { $set: { evidenceRetentionClaimId: candidate.id } }, { new: true, session },
        );
        if (!deviceLock) return;
        claimed = await DeviceEvidence.findOneAndUpdate({
          _id: candidate.id, deviceId: candidate.deviceId, status: candidate.status,
          legalHold: { $ne: true }, retentionUntil: { $lte: now },
        }, { $set: { status: "retention_pending", retentionClaimedAt: new Date() } }, { new: true, session }).select("+providerObjectKey +sha256");
        if (!claimed) throw new Error("RETENTION_CLAIM_CONFLICT");
      }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    } catch (error) {
      claimError = true;
      if (!(error instanceof Error && error.message === "RETENTION_CLAIM_CONFLICT")) {
        failed++; console.error(`Could not claim retention for evidence ${candidate.id}.`, error);
      } else skipped++;
    } finally { await session.endSession(); }
    if (!claimed) { if (!claimError) skipped++; continue; }

    try {
      await appendEvidenceCustodyEvent({ evidenceId: claimed._id, deviceId: claimed.deviceId, action: "RETENTION_EVALUATED", actorId: "system:retention", actorRole: "system", authorizationBasis: "approved evidence retention policy and atomic device/evidence claim", reason: "Retention expiry; legal hold and active dispute excluded by transaction.", fileSha256: claimed.sha256, status: "retention_pending" });
      await evidenceStorage.deletePrivateObject(claimed.providerObjectKey);
      await appendEvidenceCustodyEvent({ evidenceId: claimed._id, deviceId: claimed.deviceId, action: "DISPOSAL_RECORDED", actorId: "system:retention", actorRole: "system", authorizationBasis: "approved evidence retention policy and confirmed provider deletion", reason: "Private evidence object deletion confirmed by storage provider.", fileSha256: claimed.sha256, status: "deleted" });
      await Device.updateOne({ _id: claimed.deviceId, evidenceRetentionClaimId: claimed._id }, { $unset: { evidenceRetentionClaimId: 1 } });
      disposed++;
    } catch (error) {
      failed++;
      // Keep both claim and evidence unavailable; operator reconciliation is required before unlocking.
      console.error(`Retention failed for evidence ${candidate.id}; device lock and retention_pending state are preserved.`, error);
    }
  }
  console.log(JSON.stringify({ disposed, skipped, failed, note: "Failed claims remain unavailable and retain the device lock for safe reconciliation." }, null, 2));
  if (failed) process.exitCode = 2;
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => { await mongoose.disconnect(); });
