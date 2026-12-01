/**
 * Device enrollment migration (E2–E6). Idempotent and non-destructive.
 *
 *   npx tsx scripts/migrate-device-enrollment.ts            # create collections + indexes
 *   npx tsx scripts/migrate-device-enrollment.ts --dry-run  # report what would change
 *   npx tsx scripts/migrate-device-enrollment.ts --rollback # drop ONLY indexes added by this migration
 *   npx tsx scripts/migrate-device-enrollment.ts --rollback --drop-empty  # also drop new collections that hold no documents
 *
 * Never drops data. Existing collections (devices, deviceidentifierobservations, auditlogs)
 * only gain indexes; no document is rewritten.
 */
import mongoose from "mongoose";
import {
  DeviceAttestation, DeviceCapability, DeviceEnrollment, DeviceEnrollmentChallenge, DeviceEnrollmentEvent, DeviceInstallation, DevicePermissionHistory,
  DeviceRiskEvent, EnterpriseDeviceAssignment, EnterpriseEnrollmentPolicy, EnterpriseManagementEvidence, InstallationRequestNonce,
} from "../src/models/deviceEnrollment.model.js";
import { DeviceIdentifierObservation } from "../src/models/deviceIdentifierObservation.model.js";
import { AuthNonce } from "../src/models/authNonce.model.js";

const NEW_MODELS = [
  DeviceInstallation, DeviceEnrollmentChallenge, InstallationRequestNonce, DeviceEnrollment, DeviceEnrollmentEvent, DeviceAttestation,
  DeviceCapability, DevicePermissionHistory, DeviceRiskEvent, EnterpriseDeviceAssignment, EnterpriseManagementEvidence, EnterpriseEnrollmentPolicy, AuthNonce,
];
const ADDED_EXISTING_INDEXES: Array<{ model: mongoose.Model<any>; name: string }> = [
  { model: DeviceIdentifierObservation as mongoose.Model<any>, name: "installationId_1" },
];

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URI is required");
  await mongoose.connect(uri);
  try {
    if (args.has("--rollback")) {
      for (const model of NEW_MODELS) {
        const exists = (await mongoose.connection.db!.listCollections({ name: model.collection.collectionName }).toArray()).length > 0;
        if (!exists) continue;
        const count = await model.estimatedDocumentCount();
        if (args.has("--drop-empty") && count === 0) {
          console.log(`[rollback] drop empty collection ${model.collection.collectionName}`);
          if (!dryRun) await model.collection.drop();
        } else {
          console.log(`[rollback] drop secondary indexes on ${model.collection.collectionName} (${count} documents retained)`);
          if (!dryRun) await model.collection.dropIndexes();
        }
      }
      for (const { model, name } of ADDED_EXISTING_INDEXES) {
        console.log(`[rollback] drop index ${name} on ${model.collection.collectionName}`);
        if (!dryRun) await model.collection.dropIndex(name).catch(() => undefined);
      }
      return;
    }
    for (const model of [...NEW_MODELS, DeviceIdentifierObservation as mongoose.Model<any>]) {
      if (dryRun) {
        const diff = await model.diffIndexes();
        console.log(`[dry-run] ${model.collection.collectionName}: create ${JSON.stringify(diff.toCreate)} (drop suppressed: ${JSON.stringify(diff.toDrop)})`);
        continue;
      }
      await model.createCollection().catch(() => undefined);
      // createIndexes (not syncIndexes): never drops indexes that exist outside this schema.
      await model.createIndexes();
      console.log(`[migrate] ${model.collection.collectionName}: indexes ensured`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
