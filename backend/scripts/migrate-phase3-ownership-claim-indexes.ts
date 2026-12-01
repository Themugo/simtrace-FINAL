import mongoose from "mongoose";
import { env } from "../src/config/environment.js";

const apply = process.argv.includes("--apply");
const collectionName = "device_ownership_claims";
const legacyIndexName = "claimantId_1_imeiHash_1";

async function main() {
  await mongoose.connect(env.DATABASE_URL);
  const collection = mongoose.connection.collection(collectionName);
  const indexes = await collection.indexes();
  const legacy = indexes.find((index) => index.name === legacyIndexName);
  const desiredName = "claimantId_1_imeiHash_1_activeClaim_1";
  const desired = indexes.find((index) => index.name === desiredName);

  console.log(JSON.stringify({
    mode: apply ? "APPLY" : "DRY_RUN",
    collection: collectionName,
    legacyIndexPresent: Boolean(legacy),
    desiredIndexPresent: Boolean(desired),
    action: apply ? "Drop obsolete status-scoped unique index and create activeClaim-scoped unique index" : "No database changes. Re-run with --apply only after reviewing the index report.",
  }, null, 2));

  if (apply) {
    if (legacy) await collection.dropIndex(legacyIndexName);
    if (!desired) {
      await collection.createIndex(
        { claimantId: 1, imeiHash: 1, activeClaim: 1 },
        { unique: true, partialFilterExpression: { activeClaim: true }, name: desiredName },
      );
    }
    await collection.createIndex({ imeiHash: 1, activeClaim: 1 }, { name: "imeiHash_1_activeClaim_1" });
    console.log("Ownership claim indexes updated. Review index list and application behavior before release.");
  }
}

main().catch((error) => {
  console.error("Phase 3 ownership claim index migration failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}).finally(async () => {
  await mongoose.disconnect();
});
