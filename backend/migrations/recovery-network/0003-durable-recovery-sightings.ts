/**
 * 0003 — Durable recovery sightings (case evidence). Creates `recovery_sightings` WITHOUT any
 * TTL index and verifies that none exists. Rollback refuses to drop a collection holding evidence.
 */
import { RecoverySighting } from "../../src/models/recoverySighting.model.js";
import { collectionExists, countIfExists, isMain, runMigration, verifyIndexes } from "./lib.js";

export const ID = "recovery-network-0003-recovery-sightings";

export function migrate0003(argv?: string[]) {
  return runMigration(ID, async (ctx) => {
    const name = "recovery_sightings";
    ctx.report.preAudit = {
      sightings: await countIfExists(ctx.db, name),
      onLegalHold: await countIfExists(ctx.db, name, { "legalHold.active": true }),
      duplicateBuckets: (await collectionExists(ctx.db, name))
        ? await ctx.db.collection(name).aggregate([{ $group: { _id: { caseId: "$caseId", bucketStart: "$bucketStart", cell: "$cell" }, count: { $sum: 1 } } }, { $match: { count: { $gt: 1 } } }, { $limit: 20 }]).toArray()
        : [],
    };
    if (ctx.mode === "rollback") {
      const count = await countIfExists(ctx.db, name);
      if (count > 0) { ctx.log(`${count} sightings are case evidence; only secondary indexes are dropped`); await RecoverySighting.collection.dropIndexes().catch(() => undefined); }
      else if (ctx.flags.has("--drop-empty")) await RecoverySighting.collection.drop().catch(() => undefined);
      return;
    }
    if (ctx.mode === "dry-run") { ctx.report.plannedIndexes = (await RecoverySighting.diffIndexes()).toCreate; return; }
    if ((ctx.report.preAudit as any).duplicateBuckets.length) throw new Error("Duplicate case/bucket/cell sightings must be merged before the unique index can be created.");
    await RecoverySighting.createCollection().catch(() => undefined);
    await RecoverySighting.createIndexes();
    const indexes = (await collectionExists(ctx.db, name)) ? await ctx.db.collection(name).indexes() : [];
    const ttl = indexes.filter((index) => index.expireAfterSeconds !== undefined).map((index) => index.name);
    if (ttl.length) throw new Error(`recovery_sightings must not have TTL indexes (found ${ttl.join(", ")}). Evidence retention is job-controlled.`);
    ctx.report.postAudit = [await verifyIndexes(ctx.db, name, ["case_bucket_cell", "caseId_1_lastObservedAt_-1", "deviceId_1", "ownerId_1"]), { ttlIndexes: ttl }];
  }, argv);
}

if (isMain(import.meta.url)) migrate0003().catch((error) => { console.error(error); process.exit(1); });
