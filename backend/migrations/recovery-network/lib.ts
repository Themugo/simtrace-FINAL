/**
 * Shared harness for the recovery-network migrations (0001–0004).
 *
 * Conventions (all scripts):
 *   default          dry run: pre-migration audit + planned changes; writes nothing
 *   --apply          perform the migration (requires --backup-confirmed=<label>)
 *   --rollback       reverse ONLY what the migration added (indexes, empty collections, its own records)
 *   --json           machine-readable report on stdout
 * Every run records a row in `schema_migrations` (except dry runs) with counts and mode.
 * Nothing here deletes source data. See docs/recovery-network/MIGRATIONS.md for backups.
 */
import mongoose from "mongoose";

export type Mode = "dry-run" | "apply" | "rollback";

export interface MigrationContext {
  id: string;
  mode: Mode;
  flags: Set<string>;
  db: mongoose.mongo.Db;
  report: Record<string, unknown>;
  log(message: string): void;
}

export function parseMode(argv: string[]): { mode: Mode; flags: Set<string>; backupLabel?: string } {
  const flags = new Set(argv.filter((arg) => arg.startsWith("--")).map((arg) => arg.split("=")[0]));
  const backupLabel = argv.find((arg) => arg.startsWith("--backup-confirmed="))?.split("=")[1];
  const mode: Mode = flags.has("--rollback") ? "rollback" : flags.has("--apply") ? "apply" : "dry-run";
  return { mode, flags, backupLabel };
}

export async function collectionExists(db: mongoose.mongo.Db, name: string): Promise<boolean> {
  return (await db.listCollections({ name }, { nameOnly: true }).toArray()).length > 0;
}

export async function countIfExists(db: mongoose.mongo.Db, name: string, filter: Record<string, unknown> = {}): Promise<number> {
  return (await collectionExists(db, name)) ? db.collection(name).countDocuments(filter) : 0;
}

/** Duplicate values of `field` within a collection (pre-migration audit for unique indexes). */
export async function duplicateValues(db: mongoose.mongo.Db, name: string, field: string, match: Record<string, unknown> = {}): Promise<Array<{ value: unknown; count: number }>> {
  if (!(await collectionExists(db, name))) return [];
  const rows = await db.collection(name).aggregate([
    { $match: { ...match, [field]: { $exists: true, $ne: null } } },
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 50 },
  ]).toArray();
  return rows.map((row) => ({ value: row._id, count: row.count }));
}

/** Verifies that every named index exists after migration (post-migration integrity audit). */
export async function verifyIndexes(db: mongoose.mongo.Db, name: string, expected: string[]): Promise<{ collection: string; missing: string[] }> {
  if (!(await collectionExists(db, name))) return { collection: name, missing: expected };
  const present = new Set((await db.collection(name).indexes()).map((index) => index.name));
  return { collection: name, missing: expected.filter((index) => !present.has(index)) };
}

export async function runMigration(id: string, work: (ctx: MigrationContext) => Promise<void>, argv = process.argv.slice(2)): Promise<Record<string, unknown>> {
  const { mode, flags, backupLabel } = parseMode(argv);
  if (mode === "apply" && !backupLabel) {
    throw new Error(`${id}: --apply requires --backup-confirmed=<backup label>. Take and verify a backup first (docs/recovery-network/MIGRATIONS.md).`);
  }
  const ownConnection = mongoose.connection.readyState !== 1;
  if (ownConnection) {
    const uri = process.env.MONGO_URI;
    if (!uri) throw new Error("MONGO_URI is required");
    await mongoose.connect(uri);
  }
  const db = mongoose.connection.db!;
  const report: Record<string, unknown> = { migration: id, mode, startedAt: new Date().toISOString(), backupLabel: backupLabel ?? null };
  const ctx: MigrationContext = { id, mode, flags, db, report, log: (message) => { if (!flags.has("--json")) console.log(`[${id}:${mode}] ${message}`); } };
  try {
    await work(ctx);
    report.finishedAt = new Date().toISOString();
    if (mode !== "dry-run") {
      await db.collection("schema_migrations").insertOne({ migration: id, mode, at: new Date(), report: JSON.parse(JSON.stringify(report)) });
    }
    if (flags.has("--json")) console.log(JSON.stringify(report, null, 2));
    return report;
  } finally {
    if (ownConnection) await mongoose.disconnect();
  }
}

export function isMain(metaUrl: string): boolean {
  return process.argv[1] !== undefined && metaUrl === new URL(`file://${process.argv[1]}`).href;
}
