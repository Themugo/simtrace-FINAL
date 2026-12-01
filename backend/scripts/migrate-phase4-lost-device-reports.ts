import mongoose from "mongoose";
import dotenv from "dotenv";
import { LostDeviceReport } from "../src/models/lostDeviceReport.model.js";

dotenv.config();

async function main() {
  const uri = process.env.MONGO_URI || process.env.DATABASE_URL;
  if (!uri) throw new Error("Set MONGO_URI or DATABASE_URL before running the Phase 4 migration.");
  await mongoose.connect(uri);
  const collection = mongoose.connection.collection("lost_device_reports");
  const duplicateActive = await collection.aggregate([
    { $match: { active: true } },
    { $group: { _id: "$deviceId", count: { $sum: 1 }, caseReferences: { $push: "$caseReference" } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 25 },
  ]).toArray();
  if (duplicateActive.length) {
    console.error("Migration blocked: multiple active recovery cases exist for one device.", duplicateActive);
    throw new Error("Resolve duplicate active cases before creating the unique active-device index.");
  }
  await LostDeviceReport.createIndexes();
  console.log("Phase 4 lost-device report indexes created/verified.");
}
main().catch((error) => {
  console.error("Phase 4 migration failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(async () => {
  await mongoose.disconnect();
});
