import "dotenv/config";
import mongoose from "mongoose";
import { PoliceInvestigationCase, PoliceInvestigationEvent } from "../src/models/policeInvestigationCase.model.js";

/** Additive Phase 4 migration: creates collections and indexes only; no source data is rewritten. */
async function main() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGO_URI or MONGODB_URI is required");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    for (const model of [PoliceInvestigationCase, PoliceInvestigationEvent]) {
      await model.createCollection().catch((error: any) => {
        if (error?.codeName !== "NamespaceExists" && error?.code !== 48) throw error;
      });
      await model.createIndexes();
      console.log(`[phase4-investigations] indexes ready: ${model.collection.collectionName}`);
    }
    console.log(JSON.stringify({
      status: "INDEXES_CREATED",
      collections: ["police_investigation_cases", "police_investigation_events"],
      sourceRecordsModified: false,
      transactionsRequired: true,
      deploymentRequirement: "MongoDB replica set or transaction-capable deployment is required for atomic case/event writes.",
    }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}
main().catch(error => { console.error("[phase4-investigations] migration failed", error); process.exitCode = 1; });
