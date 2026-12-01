import mongoose from "mongoose";
import { evidenceStorage } from "../src/services/deviceEvidenceStorage.service.js";
import { malwareScanner } from "../src/services/deviceEvidenceScanning.service.js";

const mongoUri = process.env.MONGO_URI || process.env.DATABASE_URL;
async function main() {
  const storage = await evidenceStorage.healthCheck();
  const scanner = await malwareScanner.healthCheck();
  let database: Record<string, unknown> = { configured: Boolean(mongoUri), operational: false };
  if (mongoUri) {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    try {
      const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
      database = { configured: true, operational: Boolean(hello.setName && hello.isWritablePrimary), replicaSet: hello.setName || null, writablePrimary: Boolean(hello.isWritablePrimary) };
    } finally { await mongoose.disconnect(); }
  }
  const result = { storage, scanner, database };
  console.log(JSON.stringify(result, null, 2));
  if (!storage.operational || !scanner.operational || !database.operational) process.exitCode = 2;
}
main().catch(error => { console.error("Phase 7 provider smoke test failed.", error); process.exitCode = 1; });
