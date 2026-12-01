import crypto from "node:crypto";
import type { AuthorityRepositories } from "../../../repositories/authority/authorityRepositories.js";
import type { AuthorityTransactionRunner } from "./authorityOperationalServices.js";

const digest = (value: unknown) => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const id = () => crypto.randomUUID();

export interface AuthorityEvidenceActor {
  authorityId: string;
  officerId: string;
  institutionId: string;
  caseId: string;
  requestId: string;
}

/** Authority-owned evidence metadata, custody, audit and outbox operations.
 * Object bytes are handled only by an injected private-storage adapter; this service
 * never accepts a client-selected storage path or public URL. */
export function createAuthorityEvidenceServices(input: {
  repositories: AuthorityRepositories;
  withTransaction: AuthorityTransactionRunner;
}) {
  const { repositories, withTransaction } = input;

  async function appendAudit(actor: AuthorityEvidenceActor, action: string, targetType: string, targetReference: string,
    decision: "ALLOW" | "DENY", outcome: "SUCCESS" | "FAILURE" | "REJECTED", metadata: unknown, session: import("mongoose").ClientSession) {
    const previous = await repositories.auditEvents.findMany({ authorityId: actor.authorityId }, 1, session, { occurredAt: -1, auditEventId: -1 });
    const previousEventHash = previous[0]?.eventHash ?? "GENESIS";
    const occurredAt = new Date();
    const metadataDigest = digest(metadata);
    const event = {
      auditEventId: id(), authorityId: actor.authorityId, actorOfficerId: actor.officerId,
      institutionId: actor.institutionId, action, targetType, targetReference, caseId: actor.caseId,
      requestId: actor.requestId, authorizationDecision: decision, outcome, metadataDigest,
      occurredAt, previousEventHash,
    };
    const eventHash = digest({ ...event, occurredAt: occurredAt.toISOString() });
    await repositories.auditEvents.create({ ...event, eventHash }, session);
    return eventHash;
  }

  async function appendCustody(actor: AuthorityEvidenceActor, evidence: any, eventType: string,
    fromCustodianId: string | null, toCustodianId: string | null, reasonDigest: string | null,
    session: import("mongoose").ClientSession) {
    const previous = await repositories.evidenceCustodyEvents.findMany(
      { authorityId: actor.authorityId, evidenceId: evidence.evidenceId }, 1, session, { occurredAt: -1, custodyEventId: -1 });
    const previousEventHash = previous[0]?.eventHash ?? "GENESIS";
    const occurredAt = new Date();
    const body = { custodyEventId: id(), authorityId: actor.authorityId, evidenceId: evidence.evidenceId,
      caseId: actor.caseId, eventType, actorOfficerId: actor.officerId, fromCustodianId, toCustodianId,
      evidenceSha256: evidence.sha256, occurredAt, reasonDigest, previousEventHash };
    const eventHash = digest({ ...body, occurredAt: occurredAt.toISOString() });
    await repositories.evidenceCustodyEvents.create({ ...body, eventHash }, session);
    return eventHash;
  }

  return {
    audit: {
      append: (actor: AuthorityEvidenceActor, action: string, targetType: string, targetReference: string,
        decision: "ALLOW" | "DENY", outcome: "SUCCESS" | "FAILURE" | "REJECTED", metadata: unknown) =>
        withTransaction(session => appendAudit(actor, action, targetType, targetReference, decision, outcome, metadata, session)),
    },
    evidence: {
      async register(input: { evidenceId: string; classification: "DOCUMENT" | "IMAGE" | "VIDEO" | "AUDIO" | "OTHER";
        sha256: string; byteLength: number; contentType: string; objectKey: string; objectVersion: string }, actor: AuthorityEvidenceActor) {
        if (!/^[a-f0-9]{64}$/.test(input.sha256) || input.byteLength < 1 || !input.objectKey || !input.objectVersion) throw new Error("Evidence integrity and private storage metadata are required.");
        return withTransaction(async session => {
          const existing = await repositories.evidence.findOne({ authorityId: actor.authorityId, evidenceId: input.evidenceId }, session);
          if (existing) throw new Error("Evidence identifier already exists.");
          const registeredAt = new Date();
          const record = await repositories.evidence.create({ ...input, authorityId: actor.authorityId, caseId: actor.caseId,
            submittedByOfficerId: actor.officerId, scanStatus: "PENDING", status: "QUARANTINED", registeredAt }, session);
          await appendCustody(actor, record, "REGISTERED", null, actor.officerId, null, session);
          await appendAudit(actor, "EVIDENCE_REGISTERED", "EVIDENCE", input.evidenceId, "ALLOW", "SUCCESS", { sha256: input.sha256, byteLength: input.byteLength }, session);
          return record;
        });
      },
      async recordScanResult(input: { evidenceId: string; scanStatus: "CLEAN" | "REJECTED" | "UNAVAILABLE" | "ERROR"; scannerReference: string }, actor: AuthorityEvidenceActor) {
        return withTransaction(async session => {
          const record = await repositories.evidence.findOne({ authorityId: actor.authorityId, evidenceId: input.evidenceId, caseId: actor.caseId }, session);
          if (!record) throw new Error("Evidence not found in this authorized case.");
          const status = input.scanStatus === "CLEAN" ? "AVAILABLE" : input.scanStatus === "REJECTED" ? "REJECTED" : "QUARANTINED";
          await repositories.evidence.updateOne({ authorityId: actor.authorityId, evidenceId: input.evidenceId, status: "QUARANTINED" },
            { $set: { scanStatus: input.scanStatus, status } }, session);
          await appendCustody(actor, record, "SCANNED", null, null, null, session);
          await appendAudit(actor, "EVIDENCE_SCAN_RESULT", "EVIDENCE", input.evidenceId, "ALLOW", "SUCCESS", { scanStatus: input.scanStatus, scannerReference: input.scannerReference }, session);
          return { evidenceId: input.evidenceId, scanStatus: input.scanStatus, status };
        });
      },
    },
    outbox: {
      enqueue(input: { eventType: string; aggregateType: string; aggregateId: string; payload: unknown; correlationId: string }, actor: AuthorityEvidenceActor) {
        return withTransaction(async session => {
          const eventId = id();
          const payloadDigest = digest(input.payload);
          const event = await repositories.outboxEvents.create({ eventId, authorityId: actor.authorityId, ...input,
            payloadDigest, status: "PENDING", attempts: 0, nextAttemptAt: new Date() }, session);
          await appendAudit(actor, "OUTBOX_EVENT_QUEUED", input.aggregateType, input.aggregateId, "ALLOW", "SUCCESS", { eventId, eventType: input.eventType, payloadDigest }, session);
          return event;
        });
      },
    },
    notifications: {
      enqueue(input: { notificationId: string; recipientOfficerId: string; channel: "EMAIL" | "SMS" | "IN_APP";
        templateCode: string; payload: unknown; outboxEventId: string }, actor: AuthorityEvidenceActor) {
        return withTransaction(async session => {
          const payloadDigest = digest(input.payload);
          return repositories.notifications.create({ ...input, authorityId: actor.authorityId, payloadDigest,
            deliveryStatus: "QUEUED" }, session);
        });
      },
    },
  };
}
