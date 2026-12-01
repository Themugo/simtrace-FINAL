import { Schema, type Connection, type Model } from "mongoose";

/** Authority-owned operational schemas. These definitions are connection-agnostic;
 * createAuthorityOperationalModels registers them only on the supplied authority connection. */
const base = { timestamps: true, strict: "throw" as const, minimize: false };
const evidenceSchema = new Schema({
  evidenceId: { type: String, required: true, immutable: true },
  authorityId: { type: String, required: true, immutable: true },
  caseId: { type: String, required: true, immutable: true },
  submittedByOfficerId: { type: String, required: true, immutable: true },
  classification: { type: String, required: true, enum: ["DOCUMENT", "IMAGE", "VIDEO", "AUDIO", "OTHER"] },
  sha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ , immutable: true },
  byteLength: { type: Number, required: true, min: 1 },
  contentType: { type: String, required: true, maxlength: 160 },
  objectKey: { type: String, required: true, immutable: true, select: false },
  objectVersion: { type: String, required: true, immutable: true, maxlength: 200 },
  scanStatus: { type: String, required: true, enum: ["PENDING", "CLEAN", "REJECTED", "UNAVAILABLE", "ERROR"], default: "PENDING" },
  status: { type: String, required: true, enum: ["QUARANTINED", "AVAILABLE", "REJECTED", "RETAINED", "DISPOSED"], default: "QUARANTINED" },
  registeredAt: { type: Date, required: true, immutable: true },
  disposedAt: { type: Date, default: null },
}, base);
evidenceSchema.index({ authorityId: 1, evidenceId: 1 }, { unique: true });
evidenceSchema.index({ authorityId: 1, caseId: 1, registeredAt: -1 });
evidenceSchema.index({ authorityId: 1, scanStatus: 1, registeredAt: 1 });

const custodySchema = new Schema({
  custodyEventId: { type: String, required: true, immutable: true },
  authorityId: { type: String, required: true, immutable: true },
  evidenceId: { type: String, required: true, immutable: true },
  caseId: { type: String, required: true, immutable: true },
  eventType: { type: String, required: true, enum: ["REGISTERED", "SCANNED", "STORED", "TRANSFERRED", "ACCESSED", "VERIFIED", "REJECTED", "DISPOSED"] },
  actorOfficerId: { type: String, required: true, immutable: true },
  fromCustodianId: { type: String, default: null, immutable: true },
  toCustodianId: { type: String, default: null, immutable: true },
  evidenceSha256: { type: String, required: true, match: /^[a-f0-9]{64}$/, immutable: true },
  occurredAt: { type: Date, required: true, immutable: true },
  reasonDigest: { type: String, default: null, match: /^[a-f0-9]{64}$/ , immutable: true },
  previousEventHash: { type: String, required: true, immutable: true },
  eventHash: { type: String, required: true, match: /^[a-f0-9]{64}$/, immutable: true },
}, { ...base, versionKey: false });
custodySchema.index({ authorityId: 1, custodyEventId: 1 }, { unique: true });
custodySchema.index({ authorityId: 1, evidenceId: 1, occurredAt: 1 });

const auditSchema = new Schema({
  auditEventId: { type: String, required: true, immutable: true },
  authorityId: { type: String, required: true, immutable: true },
  actorOfficerId: { type: String, required: true, immutable: true },
  institutionId: { type: String, required: true, immutable: true },
  action: { type: String, required: true, immutable: true, maxlength: 120 },
  targetType: { type: String, required: true, immutable: true, maxlength: 100 },
  targetReference: { type: String, required: true, immutable: true, maxlength: 200 },
  caseId: { type: String, default: null, immutable: true },
  requestId: { type: String, required: true, immutable: true, maxlength: 160 },
  authorizationDecision: { type: String, required: true, enum: ["ALLOW", "DENY"], immutable: true },
  outcome: { type: String, required: true, enum: ["SUCCESS", "FAILURE", "REJECTED"], immutable: true },
  metadataDigest: { type: String, required: true, match: /^[a-f0-9]{64}$/, immutable: true },
  occurredAt: { type: Date, required: true, immutable: true },
  previousEventHash: { type: String, required: true, immutable: true },
  eventHash: { type: String, required: true, match: /^[a-f0-9]{64}$/, immutable: true },
}, { ...base, versionKey: false });
auditSchema.index({ authorityId: 1, auditEventId: 1 }, { unique: true });
auditSchema.index({ authorityId: 1, institutionId: 1, occurredAt: -1 });
auditSchema.index({ authorityId: 1, targetType: 1, targetReference: 1, occurredAt: -1 });

const outboxSchema = new Schema({
  eventId: { type: String, required: true, immutable: true },
  authorityId: { type: String, required: true, immutable: true },
  eventType: { type: String, required: true, immutable: true, maxlength: 160 },
  aggregateType: { type: String, required: true, immutable: true, maxlength: 100 },
  aggregateId: { type: String, required: true, immutable: true, maxlength: 200 },
  payload: { type: Schema.Types.Mixed, required: true, immutable: true },
  payloadDigest: { type: String, required: true, match: /^[a-f0-9]{64}$/, immutable: true },
  correlationId: { type: String, required: true, immutable: true, maxlength: 160 },
  status: { type: String, required: true, enum: ["PENDING", "PROCESSING", "DELIVERED", "RETRY", "DEAD_LETTER"], default: "PENDING" },
  attempts: { type: Number, required: true, default: 0, min: 0 },
  nextAttemptAt: { type: Date, required: true, default: Date.now },
  lockedAt: { type: Date, default: null },
  deliveredAt: { type: Date, default: null },
  lastErrorCode: { type: String, default: null, maxlength: 100 },
}, base);
outboxSchema.index({ authorityId: 1, eventId: 1 }, { unique: true });
outboxSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });

const notificationSchema = new Schema({
  notificationId: { type: String, required: true, immutable: true },
  authorityId: { type: String, required: true, immutable: true },
  recipientOfficerId: { type: String, required: true, immutable: true },
  channel: { type: String, required: true, enum: ["EMAIL", "SMS", "IN_APP"] },
  templateCode: { type: String, required: true, maxlength: 100 },
  payload: { type: Schema.Types.Mixed, required: true },
  payloadDigest: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  deliveryStatus: { type: String, required: true, enum: ["QUEUED", "SENT", "FAILED", "CANCELLED"], default: "QUEUED" },
  outboxEventId: { type: String, required: true, immutable: true },
  deliveredAt: { type: Date, default: null },
}, base);
notificationSchema.index({ authorityId: 1, notificationId: 1 }, { unique: true });
notificationSchema.index({ authorityId: 1, recipientOfficerId: 1, createdAt: -1 });

export interface AuthorityOperationalModels {
  AuthorityEvidence: Model<any>;
  AuthorityEvidenceCustodyEvent: Model<any>;
  AuthorityAuditEvent: Model<any>;
  AuthorityOutboxEvent: Model<any>;
  AuthorityNotification: Model<any>;
}

export function createAuthorityOperationalModels(connection: Connection): AuthorityOperationalModels {
  if (!connection || connection.readyState !== 1) throw new Error("A connected authority database connection is required.");
  const register = (name: string, schema: Schema) => {
    const existing = connection.models[name];
    if (existing && existing.schema !== schema) throw new Error(`Authority model ${name} is already registered with a different schema.`);
    return existing ?? connection.model(name, schema);
  };
  return {
    AuthorityEvidence: register("AuthorityEvidence", evidenceSchema),
    AuthorityEvidenceCustodyEvent: register("AuthorityEvidenceCustodyEvent", custodySchema),
    AuthorityAuditEvent: register("AuthorityAuditEvent", auditSchema),
    AuthorityOutboxEvent: register("AuthorityOutboxEvent", outboxSchema),
    AuthorityNotification: register("AuthorityNotification", notificationSchema),
  };
}
