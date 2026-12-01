import mongoose, { Schema } from "mongoose";
const { ObjectId } = Schema.Types;
const opts = { timestamps: true, versionKey: false } as const;

const membershipSchema = new Schema({
  participantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  userId: { type: String, required: true, index: true },
  role: { type: String, required: true, enum: ["owner", "organization_owner", "organization_admin", "security_admin", "operations_manager", "authorized_operator", "investigator", "claims_officer", "auditor", "read_only_reviewer"] },
  status: { type: String, enum: ["invited", "active", "suspended", "terminated"], default: "invited", index: true },
  invitedBy: { type: String, required: true }, acceptedAt: Date, approvedBy: String, approvedAt: Date,
}, opts);
membershipSchema.index({ participantId: 1, userId: 1 }, { unique: true });

const signingKeySchema = new Schema({
  participantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  keyId: { type: String, required: true, unique: true }, algorithm: { type: String, enum: ["Ed25519"], required: true },
  publicKeyPem: { type: String, required: true, select: false }, fingerprint: { type: String, required: true, index: true },
  status: { type: String, enum: ["pending", "active", "retiring", "revoked", "expired"], default: "pending", index: true },
  validFrom: Date, validUntil: Date, revokedAt: Date, revokedBy: String, rotationOf: String, approvedBy: String, approvedAt: Date,
}, opts);
signingKeySchema.index({ participantId: 1, status: 1, validUntil: 1 });

const searchSchema = new Schema({
  searchRef: { type: String, required: true, unique: true }, requesterParticipantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  ownerUserId: String, deviceId: { type: ObjectId, ref: "Device", required: true, index: true }, recoveryCaseId: { type: ObjectId, ref: "LostDeviceReport" },
  purpose: { type: String, required: true }, jurisdiction: { type: String, required: true }, authorizationRef: { type: String, required: true },
  consentRef: String, caseAssignmentRef: String, status: { type: String, enum: ["pending_review", "authorized", "dispatching", "in_progress", "completed", "rejected", "cancelled", "expired"], default: "pending_review", index: true },
  expiresAt: { type: Date, required: true, index: true }, participantResponses: [{ participantId: ObjectId, status: String, responseAt: Date, reasonCode: String }],
}, opts);

const deliverySchema = new Schema({
  eventId: { type: String, required: true, unique: true }, sourceParticipantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  targetParticipantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true }, eventType: { type: String, required: true }, schemaVersion: { type: String, required: true },
  correlationId: { type: String, required: true, index: true }, idempotencyKey: { type: String, required: true }, payload: { type: Schema.Types.Mixed, required: true, select: false },
  payloadDigest: { type: String, required: true }, keyId: { type: String, required: true }, signature: { type: String, required: true, select: false },
  status: { type: String, enum: ["pending", "delivered", "acknowledged", "failed", "expired", "rejected", "dead_lettered"], default: "pending", index: true },
  attempts: { type: Number, default: 0 }, maxAttempts: { type: Number, default: 8 }, nextAttemptAt: { type: Date, default: Date.now, index: true }, expiresAt: { type: Date, required: true },
  acknowledgedAt: Date, lastFailureCode: String, history: [{ at: Date, status: String, code: String }],
}, opts);
deliverySchema.index({ sourceParticipantId: 1, idempotencyKey: 1 }, { unique: true });
deliverySchema.index({ status: 1, nextAttemptAt: 1, expiresAt: 1 });

export const FederationMembership: mongoose.Model<Record<string, any>> = mongoose.models.FederationMembership || mongoose.model("FederationMembership", membershipSchema);
export const FederationSigningKey: mongoose.Model<Record<string, any>> = mongoose.models.FederationSigningKey || mongoose.model("FederationSigningKey", signingKeySchema);
export const FederationSearch: mongoose.Model<Record<string, any>> = mongoose.models.FederationSearch || mongoose.model("FederationSearch", searchSchema);
export const FederationDelivery: mongoose.Model<Record<string, any>> = mongoose.models.FederationDelivery || mongoose.model("FederationDelivery", deliverySchema);
