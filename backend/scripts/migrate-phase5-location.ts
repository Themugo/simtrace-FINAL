import mongoose from "mongoose";
import { LocationConsent, TrackingSession, LocationRecord, LocationAccessAudit } from "../src/models/location.model.js";

async function main() {
  const uri=process.env.MONGO_URI;
  if(!uri) throw new Error("MONGO_URI is required.");
  await mongoose.connect(uri);
  try {
    await Promise.all([
      LocationConsent.createCollection().catch(()=>undefined),
      TrackingSession.createCollection().catch(()=>undefined),
      LocationRecord.createCollection().catch(()=>undefined),
      LocationAccessAudit.createCollection().catch(()=>undefined),
    ]);
    await Promise.all([
      LocationConsent.createIndexes(), TrackingSession.createIndexes(),
      LocationRecord.createIndexes(), LocationAccessAudit.createIndexes(),
    ]);
    console.log("Phase 5 location collections and indexes are ready. No existing device or location records were rewritten.");
  } finally { await mongoose.disconnect(); }
}
main().catch(error=>{console.error(error instanceof Error?error.message:"Migration failed");process.exitCode=1;});
