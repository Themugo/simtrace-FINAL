import mongoose, { Types } from "mongoose";
import { DeviceEvidence } from "../models/deviceEvidence.model.js";
import { EvidenceCustodyEvent, type EvidenceCustodyAction } from "../models/evidenceCustodyEvent.model.js";
import { AppError } from "../utils/AppError.js";
import { hashCustodyEvent } from "./evidenceCustodyHash.js";
import { NotificationOutbox } from "../models/notificationOutbox.model.js";
import { Device } from "../models/device.model.js";
import { User } from "../../db/index.js";

const ZERO_HASH = "0".repeat(64);
export async function appendEvidenceCustodyEvent(input: {
  evidenceId: Types.ObjectId; deviceId: Types.ObjectId; action: EvidenceCustodyAction;
  actorId: string; actorRole: string; authorizationBasis: string; reason?: string;
  requestId?: string; source?: string; fileSha256?: string; metadata?: Record<string, unknown>;
  legalHold?: boolean; status?: "upload_pending" | "quarantined" | "scan_pending" | "available" | "rejected" | "integrity_failed" | "retention_pending" | "deleted";
  malwareScanStatus?: "not_configured" | "pending" | "clean" | "infected";
}): Promise<void> {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const evidence = await DeviceEvidence.findOne({ _id: input.evidenceId, deviceId: input.deviceId }).session(session);
      if (!evidence) throw AppError.notFound("Evidence not found");
      if (input.legalHold === true && (evidence as any).status === "retention_pending") throw new AppError("Evidence disposal has already been atomically claimed; legal hold cannot be applied afterward.", 409, "EVIDENCE_RETENTION_CLAIMED");
      const sequence = Number((evidence as any).custodySequence || 0) + 1;
      const previousEventHash = String((evidence as any).custodyHeadHash || ZERO_HASH);
      const occurredAt = new Date();
      const serverReceivedAt = new Date();
      const payload = {
        evidenceId: String(input.evidenceId), deviceId: String(input.deviceId), sequence,
        action: input.action, actorId: input.actorId, actorRole: input.actorRole,
        occurredAt: occurredAt.toISOString(), serverReceivedAt: serverReceivedAt.toISOString(),
        reason: input.reason || null, authorizationBasis: input.authorizationBasis,
        requestId: input.requestId || null, source: input.source || null,
        fileSha256: input.fileSha256 || null, previousEventHash,
        metadata: input.metadata || {},
      };
      const eventHash = hashCustodyEvent(payload);
      const updated = await DeviceEvidence.updateOne(
        { _id: evidence._id, custodySequence: Number((evidence as any).custodySequence || 0), custodyHeadHash: previousEventHash },
        { $set: { custodySequence: sequence, custodyHeadHash: eventHash, ...(input.legalHold === undefined ? {} : { legalHold: input.legalHold }), ...(input.status === undefined ? {} : { status: input.status }), ...(input.malwareScanStatus === undefined ? {} : { malwareScanStatus: input.malwareScanStatus }) } }, { session },
      );
      if (updated.modifiedCount !== 1) throw new AppError("Concurrent custody update; retry the operation.", 409, "CUSTODY_SEQUENCE_CONFLICT");
      await EvidenceCustodyEvent.create([{
        ...payload, occurredAt, serverReceivedAt, eventHash,
      }], { session });
      const notifyActions = new Set(["SUBMITTED", "INTEGRITY_FAILED", "SCAN_INFECTED", "SCAN_UNAVAILABLE", "LEGAL_HOLD_APPLIED", "LEGAL_HOLD_RELEASED", "EXPORTED"]);
      if (notifyActions.has(input.action)) {
        const device = await Device.findById(input.deviceId).select("owner").session(session).lean();
        const recipients = new Set<string>();
        if (Types.ObjectId.isValid(input.actorId)) recipients.add(input.actorId);
        if ((device as any)?.owner) recipients.add(String((device as any).owner));
        if (["INTEGRITY_FAILED", "SCAN_INFECTED"].includes(input.action)) {
          const admins = await User.find({ role: { $in: ["admin", "super_admin"] } }).select("_id").limit(25).session(session).lean();
          admins.forEach((admin: any) => recipients.add(String(admin._id)));
        }
        if (recipients.size) {
          const critical = ["INTEGRITY_FAILED", "SCAN_INFECTED"].includes(input.action);
          await NotificationOutbox.create([{
            eventId: `evidence:${String(input.evidenceId)}:${sequence}`, eventType: `evidence.${input.action.toLowerCase()}`, version: 1,
            source: "evidence-custody", severity: critical ? "critical" : input.action === "SCAN_UNAVAILABLE" ? "warning" : "info",
            recipients: [...recipients], title: critical ? "SIMTRACE evidence security alert" : "SIMTRACE evidence activity",
            message: critical ? "An evidence integrity or malware-scan security issue requires review. Sign in to the restricted evidence workspace." : `An authorized evidence workflow event was recorded: ${input.action.toLowerCase().replace(/_/g, " ")}.`,
            notificationType: critical ? "SECURITY_ALERT" : "SYSTEM_MESSAGE", requiresAcknowledgement: critical,
            escalationAfterSeconds: critical ? 900 : undefined, escalationRole: critical ? "admin" : undefined,
            status: "pending", attempts: 0, maxAttempts: 8, nextAttemptAt: new Date(), createdAt: new Date(),
          }], { session });
        }
      }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  } finally { await session.endSession(); }
}

export async function verifyEvidenceCustody(evidenceId: Types.ObjectId): Promise<{
  valid: boolean; eventCount: number; verifiedThroughSequence: number; calculatedHeadHash: string;
  storedHeadHash: string; failures: string[];
}> {
  const evidence = await DeviceEvidence.findById(evidenceId).select("+providerObjectKey").lean();
  if (!evidence) throw AppError.notFound("Evidence not found");
  const events = await EvidenceCustodyEvent.find({ evidenceId }).sort({ sequence: 1 }).lean();
  const failures: string[] = [];
  if (events.length === 0) failures.push("No custody events exist for this evidence record");
  let previous = ZERO_HASH;
  let expectedSequence = 1;
  for (const event of events) {
    const payload = {
      evidenceId: String(event.evidenceId), deviceId: String(event.deviceId), sequence: event.sequence,
      action: event.action, actorId: event.actorId, actorRole: event.actorRole,
      occurredAt: new Date(event.occurredAt).toISOString(), serverReceivedAt: new Date(event.serverReceivedAt).toISOString(),
      reason: event.reason || null, authorizationBasis: event.authorizationBasis,
      requestId: event.requestId || null, source: event.source || null,
      fileSha256: event.fileSha256 || null, previousEventHash: event.previousEventHash,
      metadata: event.metadata || {},
    };
    if (event.sequence !== expectedSequence) failures.push(`Sequence gap or reordering at event ${event._id}`);
    if (event.previousEventHash !== previous) failures.push(`Previous hash mismatch at sequence ${event.sequence}`);
    const calculated = hashCustodyEvent(payload);
    if (calculated !== event.eventHash) failures.push(`Event hash mismatch at sequence ${event.sequence}`);
    previous = event.eventHash;
    expectedSequence += 1;
  }
  const storedSequence = Number((evidence as any).custodySequence || 0);
  const storedHeadHash = String((evidence as any).custodyHeadHash || ZERO_HASH);
  if (storedSequence !== events.length) failures.push("Evidence custody sequence does not match event count");
  if (storedHeadHash !== previous) failures.push("Evidence custody head does not match calculated chain head");
  return { valid: failures.length === 0, eventCount: events.length, verifiedThroughSequence: Math.max(0, expectedSequence - 1), calculatedHeadHash: previous, storedHeadHash, failures };
}

export async function getEvidenceCustodyEvents(evidenceId: Types.ObjectId, limit?: number) {
  const query = EvidenceCustodyEvent.find({ evidenceId }).sort({ sequence: 1 }).select("-metadata.privateData");
  return (limit === undefined ? query : query.limit(Math.min(Math.max(limit, 1), 500))).lean();
}
