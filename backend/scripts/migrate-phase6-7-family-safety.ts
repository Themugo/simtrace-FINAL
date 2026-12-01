import mongoose from "mongoose";
import { connectDatabase } from "../src/config/database.js";
import { Family, FamilyMembership, FamilyInvitation, FamilyConsent, FamilyCheckIn, SafeguardingReport, FamilyAccessAudit } from "../src/models/familySafety.model.js";

async function main() {
  await connectDatabase();
  const models = [Family, FamilyMembership, FamilyInvitation, FamilyConsent, FamilyCheckIn, SafeguardingReport, FamilyAccessAudit];
  for (const model of models) {
    await model.createIndexes();
    console.info(`[phase6-7] indexes ensured: ${model.modelName}`);
  }
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("[phase6-7] migration failed", error);
  try { await mongoose.disconnect(); } catch { /* ignore shutdown errors */ }
  process.exitCode = 1;
});
