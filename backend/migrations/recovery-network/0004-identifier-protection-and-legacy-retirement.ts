/**
 * 0004 — Identifier protection and legacy retirement.
 *
 * Legacy sources (never mounted by the current API, but present in older databases):
 *   `sightings`      public community sightings: raw IMEI + free-text location + reporter
 *   `recoverycases`  "recovery network" cases: raw IMEI, fees/rewards, agent workflow
 *
 * Phase A (--apply): for every legacy record, write a provenance-tracked archive row holding the
 *   keyed IMEI hash and masked value (never the raw IMEI), the canonical device match, and a
 *   disposition. Legacy cases are NOT converted into canonical LostDeviceReports (that requires
 *   the verified owner's own confirmation); they are classified:
 *     linked_to_canonical_case   the device already has an active canonical case
 *     owner_action_required      a verified owner exists; with --notify-owners they are asked
 *                                (via the notification outbox) to report through the canonical workflow
 *     unresolvable               no canonical device matches
 *   Devices: audits `devices` for missing `imeiHash` (backfill uses scripts/backfill-device-identifier-hashes.ts).
 * Phase B (--apply --redact-legacy-raw): only after Phase A is complete for every record and a
 *   backup is confirmed, replaces raw IMEIs in the LEGACY collections with the keyed hash and mask.
 *   `devices.imei` is NOT removed: registration and its unique index still depend on it (blocked,
 *   see docs/recovery-network/MIGRATIONS.md).
 * Rollback deletes only this migration's archive rows; redaction cannot be undone except from backup.
 */
import { createHash } from "node:crypto";
import { hashDeviceIdentifier, maskDeviceIdentifier, normalizeDeviceIdentifier } from "../../src/services/deviceIdentifier.service.js";
import { enqueueNotification } from "../../src/services/notification.service.js";
import { collectionExists, countIfExists, isMain, runMigration } from "./lib.js";

export const ID = "recovery-network-0004-identifier-protection-legacy-retirement";
const ARCHIVE = "legacy_recovery_archive";

export type Disposition = "linked_to_canonical_case" | "owner_action_required" | "unresolvable" | "invalid_identifier";

export interface ArchiveRow {
  _id: string;
  source: "sightings" | "recoverycases";
  legacyId: string;
  imeiHash: string | null;
  imeiMasked: string | null;
  canonicalDeviceId: string | null;
  canonicalCaseId: string | null;
  disposition: Disposition;
  legacyStatus?: string;
  legacyCreatedAt?: Date | null;
  /** Free-text locations from public sightings are retained only here (restricted collection). */
  restrictedLocationText?: string | null;
  provenance: { migration: string; migratedAt: Date; sourceCollection: string; contentDigest: string };
}

/** Pure classification of one legacy record (unit-tested). */
export function planArchiveRow(input: {
  source: ArchiveRow["source"]; legacy: Record<string, any>; device: { id: string; ownerId: string | null; verified: boolean } | null;
  activeCaseId: string | null; hash: (imei: string) => string; now: Date;
}): ArchiveRow {
  const raw = typeof input.legacy.imei === "string" ? normalizeDeviceIdentifier(input.legacy.imei) : "";
  const validImei = /^\d{14,17}$/.test(raw);
  const disposition: Disposition = !validImei ? "invalid_identifier"
    : input.activeCaseId ? "linked_to_canonical_case"
      : input.device?.ownerId && input.device.verified ? "owner_action_required" : "unresolvable";
  const digestSource = JSON.stringify({ id: String(input.legacy._id), imei: raw, status: input.legacy.status ?? null, createdAt: input.legacy.createdAt ?? null });
  return {
    _id: `${input.source}:${String(input.legacy._id)}`,
    source: input.source,
    legacyId: String(input.legacy._id),
    imeiHash: validImei ? input.hash(raw) : null,
    imeiMasked: validImei ? maskDeviceIdentifier(raw) : null,
    canonicalDeviceId: input.device?.id ?? null,
    canonicalCaseId: input.activeCaseId,
    disposition,
    legacyStatus: typeof input.legacy.status === "string" ? input.legacy.status : undefined,
    legacyCreatedAt: input.legacy.createdAt ? new Date(input.legacy.createdAt) : null,
    restrictedLocationText: input.source === "sightings" && typeof input.legacy.location === "string" ? input.legacy.location.slice(0, 200) : null,
    provenance: { migration: ID, migratedAt: input.now, sourceCollection: input.source, contentDigest: createHash("sha256").update(digestSource).digest("hex") },
  };
}

export function migrate0004(argv?: string[]) {
  return runMigration(ID, async (ctx) => {
    const sources: Array<ArchiveRow["source"]> = ["sightings", "recoverycases"];
    ctx.report.preAudit = {
      legacySightings: await countIfExists(ctx.db, "sightings"),
      legacySightingsWithRawImei: await countIfExists(ctx.db, "sightings", { imei: { $regex: /^\d{14,17}$/ } }),
      legacyRecoveryCases: await countIfExists(ctx.db, "recoverycases"),
      legacyRecoveryCasesWithRawImei: await countIfExists(ctx.db, "recoverycases", { imei: { $regex: /^\d{14,17}$/ } }),
      devicesMissingImeiHash: await countIfExists(ctx.db, "devices", { imei: { $exists: true, $ne: "" }, $or: [{ imeiHash: { $exists: false } }, { imeiHash: null }] }),
      alreadyArchived: await countIfExists(ctx.db, ARCHIVE),
    };
    if (ctx.mode === "rollback") {
      const removed = (await collectionExists(ctx.db, ARCHIVE)) ? (await ctx.db.collection(ARCHIVE).deleteMany({ "provenance.migration": ID })).deletedCount : 0;
      ctx.report.rollback = { archiveRowsRemoved: removed, note: "Raw-identifier redaction (if run) can only be reversed by restoring the backup." };
      return;
    }
    const devices = ctx.db.collection("devices");
    const reports = ctx.db.collection("lost_device_reports");
    const counts: Record<string, number> = {};
    const now = new Date();
    for (const source of sources) {
      if (!(await collectionExists(ctx.db, source))) continue;
      for await (const legacy of ctx.db.collection(source).find({})) {
        const raw = typeof legacy.imei === "string" ? normalizeDeviceIdentifier(legacy.imei) : "";
        const hash = /^\d{14,17}$/.test(raw) ? hashDeviceIdentifier(raw) : null;
        const device = hash ? await devices.findOne({ imeiHash: hash }, { projection: { owner: 1, ownershipVerificationStatus: 1 } }) : null;
        const activeCase = device ? await reports.findOne({ deviceId: device._id, active: true }, { projection: { _id: 1 } }) : null;
        const row = planArchiveRow({
          source, legacy, now, hash: hashDeviceIdentifier, activeCaseId: activeCase ? String(activeCase._id) : null,
          device: device ? { id: String(device._id), ownerId: device.owner ? String(device.owner) : null, verified: device.ownershipVerificationStatus === "verified" } : null,
        });
        counts[`${source}:${row.disposition}`] = (counts[`${source}:${row.disposition}`] ?? 0) + 1;
        if (ctx.mode !== "apply") continue;
        await ctx.db.collection(ARCHIVE).updateOne({ _id: row._id as any }, { $setOnInsert: row }, { upsert: true });
        if (source === "recoverycases" && row.disposition === "owner_action_required" && ctx.flags.has("--notify-owners") && device?.owner) {
          await enqueueNotification({
            eventType: "recovery.legacy_case_retired", source: "migration:0004", recipients: [String(device.owner)], severity: "warning", notificationType: "CASE_ALERT",
            title: "Please re-report your device through SIMTRACE recovery",
            message: "An older SIMTRACE recovery request for your device has been retired. If the device is still lost or stolen, report it again from your device's recovery page so it can be protected by the current recovery network.",
            idempotencyKey: `legacy-case-retired:${row._id}`, resourceUrl: "/personal/recovery",
          });
        }
        if (ctx.flags.has("--redact-legacy-raw") && hash) {
          await ctx.db.collection(source).updateOne({ _id: legacy._id, imei: legacy.imei }, { $set: { imei: row.imeiMasked, imeiHash: hash, retiredAt: now, retiredBy: ID } });
        }
      }
    }
    ctx.report.dispositions = counts;
    if (ctx.flags.has("--redact-legacy-raw") && ctx.mode !== "apply") ctx.report.redaction = "planned (dry run)";
    ctx.report.postAudit = {
      archiveRows: await countIfExists(ctx.db, ARCHIVE, { "provenance.migration": ID }),
      archiveRowsWithRawImei: await countIfExists(ctx.db, ARCHIVE, { imeiMasked: { $regex: /^\d{14,17}$/ } }),
      legacyRawImeiRemaining: (await countIfExists(ctx.db, "sightings", { imei: { $regex: /^\d{14,17}$/ } })) + (await countIfExists(ctx.db, "recoverycases", { imei: { $regex: /^\d{14,17}$/ } })),
    };
  }, argv);
}

if (isMain(import.meta.url)) migrate0004().catch((error) => { console.error(error); process.exit(1); });
