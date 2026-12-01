/**
 * Device enrollment & identity-assurance persistence (MongoDB / Mongoose).
 *
 * These collections extend — they do not replace — the canonical `devices` registry.
 * Every record references the canonical Device by `deviceId` (string form of Device._id)
 * and the account by `userId`. Identifier provenance reuses DeviceIdentifierObservation.
 */
import mongoose, { Schema } from "mongoose";

const { Mixed } = Schema.Types;
const opts = (collection: string) => ({ collection, versionKey: false as const, minimize: false });

function model(name: string, schema: Schema) {
  return (mongoose.models[name] as mongoose.Model<any>) || mongoose.model(name, schema);
}

// ── Installation identity ───────────────────────────────────────────────────
const keySchema = new Schema({
  keyId: { type: String, required: true, match: /^[A-Za-z0-9_-]{43}$/ },
  algorithm: { type: String, enum: ["ES256"], required: true },
  publicKeySpki: { type: String, required: true, maxlength: 400 },
  storageClaim: { type: String, enum: ["android_strongbox", "android_tee_keystore", "ios_secure_enclave", "web_crypto_non_extractable", "unknown"], required: true },
  status: { type: String, enum: ["active", "retired", "revoked"], required: true },
  createdAt: { type: Date, required: true },
  retiredAt: Date,
  revokedAt: Date,
  revocationReason: { type: String, maxlength: 300 },
}, { _id: false });

const installationSchema = new Schema({
  _id: { type: String, required: true },
  userId: { type: String, required: true, index: true },
  platform: { type: String, enum: ["android", "ios", "web"], required: true },
  appVersion: { type: String, required: true, maxlength: 40 },
  osVersion: { type: String, maxlength: 40 },
  manufacturer: { type: String, maxlength: 80 },
  model: { type: String, maxlength: 120 },
  status: { type: String, enum: ["pending_key", "active", "suspended", "revoked", "compromised"], required: true, index: true },
  keys: { type: [keySchema], default: [] },
  activeKeyId: { type: String },
  deviceId: { type: String, index: true },
  enrollmentId: { type: String },
  appAttest: {
    type: new Schema({
      keyId: { type: String, required: true },
      publicKeySpki: { type: String, required: true },
      counter: { type: Number, required: true, min: 0 },
      environment: { type: String, enum: ["production", "development"], required: true },
      attestedAt: { type: Date, required: true },
      lastAssertionAt: { type: Date },
    }, { _id: false }),
    required: false,
  },
  failedSignatureCount: { type: Number, default: 0, min: 0 },
  restrictions: {
    sensitiveActionsBlocked: { type: Boolean, default: false },
    stepUpRequired: { type: Boolean, default: false },
    reason: { type: String, maxlength: 300 },
    setAt: Date,
  },
  lastAuthenticatedAt: Date,
  revokedAt: Date,
  revokedBy: String,
  revocationReason: { type: String, maxlength: 300 },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
}, opts("device_installations"));
installationSchema.index({ userId: 1, status: 1, createdAt: -1 });
installationSchema.index({ "keys.keyId": 1 }, { unique: true, sparse: true });
export const DeviceInstallation = model("DeviceInstallation", installationSchema);

// ── Single-use challenges (raw challenge never stored) ──────────────────────
const challengeSchema = new Schema({
  _id: { type: String, required: true },
  challengeHash: { type: String, required: true, unique: true, match: /^[a-f0-9]{64}$/ },
  userId: { type: String, required: true },
  installationId: { type: String, required: true, index: true },
  purpose: { type: String, enum: ["installation_registration", "attestation", "key_rotation", "step_up"], required: true },
  createdAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  consumedAt: { type: Date, default: null },
}, opts("device_enrollment_challenges"));
// TTL purge one hour after expiry (consumed challenges keep their audit trail in the event ledger).
challengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });
export const DeviceEnrollmentChallenge = model("DeviceEnrollmentChallenge", challengeSchema);

// ── Request nonces (replay protection) ──────────────────────────────────────
const nonceSchema = new Schema({
  _id: { type: String, required: true }, // `${installationId}:${nonce}` — uniqueness is the replay guard
  installationId: { type: String, required: true },
  createdAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
}, opts("installation_request_nonces"));
nonceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const InstallationRequestNonce = model("InstallationRequestNonce", nonceSchema);

// ── Enrollment ──────────────────────────────────────────────────────────────
const LEVELS = ["L0", "L1", "L2", "L3", "L4"];
const enrollmentSchema = new Schema({
  _id: { type: String, required: true },
  userId: { type: String, required: true, index: true },
  installationId: { type: String, required: true },
  deviceId: { type: String, index: true },
  track: { type: String, enum: ["consumer", "enterprise"], required: true },
  level: { type: String, enum: LEVELS, required: true },
  levelComputedAt: { type: Date, required: true },
  status: { type: String, enum: ["in_progress", "completed", "suspended", "revoked"], required: true },
  organizationId: { type: String, index: true },
  assignmentId: { type: String },
  levelHistory: [{ _id: false, level: { type: String, enum: LEVELS }, at: Date, reason: { type: String, maxlength: 200 } }],
  completedAt: Date,
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
}, opts("device_enrollments"));
enrollmentSchema.index({ installationId: 1, track: 1 }, { unique: true });
enrollmentSchema.index({ track: 1, level: 1, status: 1 });
export const DeviceEnrollment = model("DeviceEnrollment", enrollmentSchema);

// ── Append-only, hash-chained enrollment event ledger ───────────────────────
const eventSchema = new Schema({
  _id: { type: String, required: true },
  installationId: { type: String, required: true },
  sequence: { type: Number, required: true, min: 0 },
  enrollmentId: String,
  userId: String,
  organizationId: { type: String, index: true },
  type: { type: String, required: true, maxlength: 80 },
  actorId: { type: String, required: true },
  occurredAt: { type: Date, required: true },
  data: { type: Mixed, default: {} },
  previousHash: { type: String, default: null },
  hash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
}, opts("device_enrollment_events"));
eventSchema.index({ installationId: 1, sequence: 1 }, { unique: true });
export const DeviceEnrollmentEvent = model("DeviceEnrollmentEvent", eventSchema);

// ── Attestation outcomes (evidence metadata only — never raw tokens) ────────
const attestationSchema = new Schema({
  _id: { type: String, required: true },
  installationId: { type: String, required: true, index: true },
  userId: { type: String, required: true },
  platform: { type: String, enum: ["android", "ios", "web"], required: true },
  provider: { type: String, enum: ["google_play_integrity", "apple_app_attest"], required: true },
  outcome: { type: String, enum: ["verified", "rejected", "unavailable", "not_configured"], required: true },
  reasons: [{ type: String, maxlength: 120 }],
  verdict: { type: Mixed, default: {} },
  evidenceDigest: { type: String, match: /^[a-f0-9]{64}$/ },
  challengeId: String,
  verifiedAt: { type: Date, required: true },
  expiresAt: Date,
  createdAt: { type: Date, required: true },
}, opts("device_attestations"));
attestationSchema.index({ installationId: 1, verifiedAt: -1 });
attestationSchema.index({ evidenceDigest: 1 }, { unique: true, sparse: true });
export const DeviceAttestation = model("DeviceAttestation", attestationSchema);

// ── Capabilities & permission history ───────────────────────────────────────
const CAPS = ["camera", "location_foreground", "location_background", "bluetooth", "microphone", "notifications", "local_network"];
const PERMS = ["not_requested", "granted", "denied", "revoked", "restricted", "temporarily_unavailable"];
const CONSENTS = ["not_asked", "given", "withdrawn"];
const capabilitySchema = new Schema({
  _id: { type: String, required: true },
  installationId: { type: String, required: true, index: true },
  userId: { type: String, required: true },
  capability: { type: String, enum: CAPS, required: true },
  platformSupport: { type: String, enum: ["supported", "unsupported", "restricted_by_platform"], required: true },
  permissionState: { type: String, enum: PERMS, required: true },
  consentState: { type: String, enum: CONSENTS, required: true },
  purpose: { type: String, required: true, maxlength: 300 },
  requestedAt: Date,
  changedAt: { type: Date, required: true },
  lastUsedAt: Date,
  availabilityReason: { type: String, maxlength: 200 },
}, opts("device_capabilities"));
export const DeviceCapability = model("DeviceCapability", capabilitySchema);

const permissionHistorySchema = new Schema({
  _id: { type: String, required: true },
  installationId: { type: String, required: true, index: true },
  userId: { type: String, required: true },
  capability: { type: String, enum: CAPS, required: true },
  fromState: { type: String, enum: [...PERMS, null], default: null },
  toState: { type: String, enum: PERMS, required: true },
  fromConsent: { type: String, enum: [...CONSENTS, null], default: null },
  toConsent: { type: String, enum: CONSENTS, required: true },
  source: { type: String, enum: ["client_report", "user_withdrawal"], required: true },
  occurredAt: { type: Date, required: true },
}, opts("device_permission_history"));
export const DevicePermissionHistory = model("DevicePermissionHistory", permissionHistorySchema);

// ── Device identity risk events ─────────────────────────────────────────────
const riskEventSchema = new Schema({
  _id: { type: String, required: true },
  userId: { type: String, index: true },
  deviceId: { type: String, index: true },
  installationId: { type: String, index: true },
  organizationId: { type: String, index: true },
  type: { type: String, required: true, maxlength: 80 },
  evidenceSource: { type: String, required: true, maxlength: 120 },
  occurredAt: { type: Date, required: true },
  category: { type: String, enum: ["informational", "low", "medium", "high", "critical"], required: true, index: true },
  score: { type: Number, min: 0, max: 100, required: true },
  explanation: { type: String, required: true, maxlength: 1000 },
  confidence: { type: String, enum: ["low", "medium", "high"], required: true },
  recommendedResponse: { type: String, required: true, maxlength: 300 },
  enforcementApplied: [{ type: String, maxlength: 80 }],
  resolutionState: { type: String, enum: ["open", "acknowledged", "resolved_benign", "resolved_confirmed", "dismissed"], required: true, index: true },
  resolvedBy: String,
  resolvedAt: Date,
  resolutionNote: { type: String, maxlength: 1000 },
  auditRef: { type: String, required: true },
  dedupeKey: { type: String },
}, opts("device_risk_events"));
riskEventSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $exists: true } } });
riskEventSchema.index({ category: 1, resolutionState: 1, occurredAt: -1 });
export const DeviceRiskEvent = model("DeviceRiskEvent", riskEventSchema);

// ── Enterprise management ───────────────────────────────────────────────────
const CHANNELS = [
  "android_enterprise_fully_managed", "android_enterprise_work_profile", "android_enterprise_corporate_work_profile",
  "apple_ade_supervised", "apple_mdm_device_enrollment", "apple_mdm_user_enrollment",
];
const assignmentSchema = new Schema({
  _id: { type: String, required: true },
  organizationId: { type: String, required: true, index: true },
  deviceId: { type: String, required: true },
  enrollmentId: String,
  installationId: String,
  ownershipDeclaration: { type: String, enum: ["organization_owned", "employee_owned", "third_party_leased"], required: true },
  managementChannel: { type: String, enum: CHANNELS, required: true },
  assignedUserId: { type: String, index: true },
  assignmentStart: { type: Date, required: true },
  assignmentEnd: Date,
  status: { type: String, enum: ["pending_management", "active", "returned", "lost", "stolen", "decommissioned", "management_revoked"], required: true },
  isCurrent: { type: Boolean, required: true },
  history: [{
    _id: false, action: { type: String, required: true, maxlength: 60 }, at: { type: Date, required: true }, actorId: { type: String, required: true },
    fromUserId: String, toUserId: String, fromStatus: String, toStatus: String, note: { type: String, maxlength: 500 },
  }],
  createdBy: { type: String, required: true },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
}, opts("enterprise_device_assignments"));
assignmentSchema.index({ deviceId: 1 }, { unique: true, partialFilterExpression: { isCurrent: true } });
assignmentSchema.index({ deviceId: 1, createdAt: -1 });
assignmentSchema.index({ organizationId: 1, status: 1, updatedAt: -1 });
export const EnterpriseDeviceAssignment = model("EnterpriseDeviceAssignment", assignmentSchema);

const managementEvidenceSchema = new Schema({
  _id: { type: String, required: true },
  organizationId: { type: String, required: true, index: true },
  deviceId: { type: String, required: true, index: true },
  assignmentId: { type: String, required: true, index: true },
  channel: { type: String, enum: CHANNELS, required: true },
  source: { type: String, enum: ["signed_provider_webhook", "administrator_declaration"], required: true },
  providerId: { type: String, maxlength: 80 },
  signatureVerified: { type: Boolean, required: true },
  managed: { type: Boolean, required: true },
  complianceState: { type: String, enum: ["compliant", "non_compliant", "unknown"], required: true },
  externalDeviceRefHash: { type: String, match: /^[a-f0-9]{64}$/ },
  observedAt: { type: Date, required: true },
  receivedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
}, opts("enterprise_management_evidence"));
export const EnterpriseManagementEvidence = model("EnterpriseManagementEvidence", managementEvidenceSchema);

const policySchema = new Schema({
  _id: { type: String, required: true },
  organizationId: { type: String, required: true, unique: true },
  version: { type: Number, required: true, min: 1 },
  minAppVersion: { type: String, maxlength: 40 },
  minOsVersion: { android: { type: String, maxlength: 20 }, ios: { type: String, maxlength: 20 } },
  requireIntegrity: { type: Boolean, required: true },
  allowedChannels: [{ type: String, enum: CHANNELS }],
  exceptions: [{
    _id: false, id: { type: String, required: true }, deviceId: { type: String, required: true }, rule: { type: String, required: true, maxlength: 60 },
    reason: { type: String, required: true, maxlength: 500 }, approvedBy: { type: String, required: true }, expiresAt: { type: Date, required: true },
  }],
  updatedBy: { type: String, required: true },
  updatedAt: { type: Date, required: true },
}, opts("enterprise_enrollment_policies"));
export const EnterpriseEnrollmentPolicy = model("EnterpriseEnrollmentPolicy", policySchema);
