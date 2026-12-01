import mongoose, { Schema } from "mongoose";

const { ObjectId } = Schema.Types;
const timestamps = { timestamps: true, versionKey: false } as const;

/** Invitation metadata only. Tokens are stored as one-way hashes and never returned after creation. */
const membershipInvitationSchema = new Schema({
  invitationRef: { type: String, required: true, unique: true, maxlength: 180 },
  partnerId: { type: ObjectId, ref: "InstitutionalPartner", required: true, index: true },
  intendedEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 180 },
  intendedUserId: { type: String, index: true },
  tokenHash: { type: String, required: true, select: false, unique: true },
  role: { type: String, required: true, maxlength: 80 },
  permissions: [{ type: String, maxlength: 100 }],
  status: { type: String, enum: ["pending", "accepted", "revoked", "expired"], default: "pending", index: true },
  invitedBy: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: true },
  acceptedAt: Date,
  revokedAt: Date,
}, timestamps);
membershipInvitationSchema.index({ partnerId:  1, intendedEmail: 1, status: 1 });

/** Public metadata for keys whose private material remains in an external KMS/HSM. */
const managedKeySchema = new Schema({
  keyId: { type: String, required: true, unique: true, maxlength: 180 },
  participantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  algorithm: { type: String, enum: ["Ed25519", "ECDSA_P256_SHA256", "RSA_PSS_SHA256"], required: true },
  provider: { type: String, enum: ["aws_kms", "gcp_kms", "azure_managed_hsm", "enterprise_hsm", "development", "participant_managed"], required: true },
  providerKeyRef: { type: String, required: true, maxlength: 500 },
  publicKeyPem: { type: String, required: true, select: false },
  fingerprint: { type: String, required: true, match: /^[a-f0-9]{64}$/i, index: true },
  status: { type: String, enum: ["pending", "active", "retiring", "revoked", "expired"], default: "pending", index: true },
  validFrom: Date,
  validUntil: Date,
  rotationOf: String,
  approvedBy: String,
  approvedAt: Date,
  revokedBy: String,
  revokedAt: Date,
}, timestamps);
managedKeySchema.index({ participantId: 1, status: 1, validUntil: 1 });

/** Resource credentials are represented by hashes and public metadata, never bearer secrets. */
const resourceIdentitySchema = new Schema({
  identityRef: { type: String, required: true, unique: true, maxlength: 180 },
  participantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  resourceId: { type: ObjectId, ref: "DetectionResource", required: true, index: true },
  credentialFingerprint: { type: String, required: true, match: /^[a-f0-9]{64}$/i },
  publicKeyPem: { type: String, select: false },
  authMethod: { type: String, enum: ["mtls", "signed_challenge", "hardware_backed", "development_token"], required: true },
  attestation: { status: { type: String, enum: ["hardware_attested", "software_registered", "owner_declared", "attestation_pending", "attestation_failed", "unverified"], default: "unverified" }, provider: String, evidenceDigest: String, verifiedAt: Date, expiresAt: Date },
  capabilities: [{ type: String, maxlength: 120 }],
  status: { type: String, enum: ["pending", "active", "suspended", "revoked", "expired"], default: "pending", index: true },
  validFrom: Date,
  expiresAt: { type: Date, required: true, index: true },
  lastAuthenticatedAt: Date,
  revokedAt: Date,
  revokedBy: String,
}, timestamps);
resourceIdentitySchema.index({ participantId: 1, resourceId: 1, status: 1 });

/** Durable outbox record. A worker must lease rows before network delivery. */
const federationOutboxSchema = new Schema({
  eventId: { type: String, required: true, unique: true, maxlength: 180 },
  sourceParticipantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  targetParticipantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  eventType: { type: String, required: true, maxlength: 120 },
  envelope: { type: Schema.Types.Mixed, required: true, select: false },
  status: { type: String, enum: ["pending", "leased", "delivered", "acknowledged", "failed", "expired", "dead_lettered"], default: "pending", index: true },
  attempts: { type: Number, default: 0, min: 0 },
  maxAttempts: { type: Number, default: 8, min: 1, max: 20 },
  nextAttemptAt: { type: Date, default: Date.now, index: true },
  leaseUntil: Date,
  lastFailureCode: String,
  deliveredAt: Date,
  acknowledgedAt: Date,
  expiresAt: { type: Date, required: true, index: true },
}, timestamps);
federationOutboxSchema.index({ status: 1, nextAttemptAt: 1, expiresAt: 1 });
federationOutboxSchema.index({ targetParticipantId: 1, eventId: 1 }, { unique: true });

/** One dispatch decision per search and participant. Business acceptance is distinct from transport ACK. */
const searchDispatchSchema = new Schema({
  searchId: { type: ObjectId, ref: "FederationSearch", required: true, index: true },
  participantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  capabilityGrantId: { type: ObjectId, ref: "FederationCapabilityGrant", required: true },
  status: { type: String, enum: ["planned", "dispatched", "received", "accepted", "rejected", "restricted", "fulfilled", "cancelled", "expired"], default: "planned", index: true },
  authorizationRef: { type: String, required: true },
  purpose: { type: String, required: true },
  scopeDigest: { type: String, required: true, match: /^[a-f0-9]{64}$/i },
  responseCode: String,
  responseAt: Date,
  eventId: String,
}, timestamps);
searchDispatchSchema.index({ searchId: 1, participantId: 1 }, { unique: true });

export const FederationMembershipInvitation: mongoose.Model<Record<string, any>> = mongoose.models.FederationMembershipInvitation || mongoose.model("FederationMembershipInvitation", membershipInvitationSchema);
export const FederationManagedKey: mongoose.Model<Record<string, any>> = mongoose.models.FederationManagedKey || mongoose.model("FederationManagedKey", managedKeySchema);
export const FederationResourceIdentity: mongoose.Model<Record<string, any>> = mongoose.models.FederationResourceIdentity || mongoose.model("FederationResourceIdentity", resourceIdentitySchema);
export const FederationOutbox: mongoose.Model<Record<string, any>> = mongoose.models.FederationOutbox || mongoose.model("FederationOutbox", federationOutboxSchema);
export const FederationSearchDispatch: mongoose.Model<Record<string, any>> = mongoose.models.FederationSearchDispatch || mongoose.model("FederationSearchDispatch", searchDispatchSchema);
