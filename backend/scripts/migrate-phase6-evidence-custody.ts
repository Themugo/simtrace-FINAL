import mongoose from "mongoose";
import { DeviceEvidence } from "../src/models/deviceEvidence.model.js";
import { EvidenceCustodyEvent } from "../src/models/evidenceCustodyEvent.model.js";

const uri = process.env.MONGO_URI;
if (!uri) throw new Error("MONGO_URI is required");
const ZERO = "0".repeat(64);
async function main() {
  await mongoose.connect(uri);
  await EvidenceCustodyEvent.createCollection().catch((e: any) => { if (e?.codeName !== "NamespaceExists") throw e; });
  await EvidenceCustodyEvent.syncIndexes();
  await DeviceEvidence.createIndexes();
  const result = await DeviceEvidence.updateMany(
    { $or: [{ custodySequence: { $exists: false } }, { custodyHeadHash: { $exists: false } }] },
    { $set: { custodySequence: 0, custodyHeadHash: ZERO, sourceMethod: "web_upload", receivedAt: new Date(), legalHold: false } },
  );
  console.log(JSON.stringify({ migration: "phase6-evidence-custody", matched: result.matchedCount, modified: result.modifiedCount, indexes: "custody and evidence indexes synced" }, null, 2));
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { await mongoose.disconnect(); });
