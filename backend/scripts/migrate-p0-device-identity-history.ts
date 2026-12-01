import 'dotenv/config';
import mongoose from 'mongoose';
import { DeviceIdentifierObservation } from '../src/models/deviceIdentifierObservation.model.js';
import { RepairerWarningPresentation, RepairerWarningAcknowledgment, RepairerVerificationReceipt } from '../src/models/repairerVerificationRecord.model.js';
import { RepairJob } from '../src/models/repairJob.model.js';
import { BusinessInspection } from '../src/models/businessInspection.model.js';

/** Additive P0 migration. It never rewrites identifiers or guesses a device match. */
async function main() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGO_URI or MONGODB_URI is required');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    for (const model of [DeviceIdentifierObservation, RepairerWarningPresentation, RepairerWarningAcknowledgment, RepairerVerificationReceipt, RepairJob, BusinessInspection]) {
      await model.createCollection().catch((error: any) => { if (error?.codeName !== 'NamespaceExists' && error?.code !== 48) throw error; });
      await model.createIndexes();
      console.log(`[p0-device-identity] indexes ready: ${model.collection.collectionName}`);
    }
    let scanned = 0; let linked = 0; let unresolved = 0;
    const cursor = RepairJob.find({ canonicalDeviceId: null, 'deviceVerification.inspectionId': { $exists: true } }).cursor();
    for await (const job of cursor) {
      scanned++;
      const inspection: any = await BusinessInspection.findOne({ _id: job.deviceVerification?.inspectionId, organizationId: job.organizationId, branchId: job.branchId }).select('matchedDeviceId').lean();
      if (!inspection?.matchedDeviceId) { unresolved++; continue; }
      await RepairJob.updateOne({ _id: job._id, canonicalDeviceId: null }, { $set: { canonicalDeviceId: inspection.matchedDeviceId, identityResolution: 'resolved' } });
      linked++;
    }
    console.log(JSON.stringify({ scanned, linked, unresolved, note: 'Only same-organization, same-branch inspection links were used. No identifier guessing or historical hash rewriting was performed.' }, null, 2));
  } finally { await mongoose.disconnect(); }
}
main().catch(error => { console.error('[p0-device-identity] migration failed', error); process.exitCode = 1; });
