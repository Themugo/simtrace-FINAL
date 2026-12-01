import mongoose, { Schema, Types } from "mongoose";

const { ObjectId } = Schema.Types;
const timestamps = { timestamps: true, versionKey: false } as const;

export type FederationParticipantType = "device_owner" | "law_enforcement" | "telecom" | "insurance";
export type FederationLifecycleStatus = "pending" | "approved" | "suspended" | "revoked" | "expired";
export type DetectionResourceType = "owner_device" | "ble_beacon" | "uwb_anchor" | "wifi_gateway" | "fixed_gateway" | "vehicle_scanner" | "field_scanner" | "operator_network" | "inspection_resource";

/** A participant is a control boundary, not merely a user role. Institutional participants
 * reference the existing InstitutionalPartner record; device owners use their account ID. */
const participantSchema = new Schema({
  participantRef: { type: String, required: true, unique: true, maxlength: 180, index: true },
  participantType: { type: String, required: true, enum: ["device_owner", "law_enforcement", "telecom", "insurance"] },
  ownerUserId: { type: String, maxlength: 128, index: true },
  organizationId: { type: ObjectId, ref: "InstitutionalPartner", index: true },
  country: { type: String, uppercase: true, minlength: 2, maxlength: 2, required: true },
  jurisdiction: { type: String, required: true, maxlength: 120 },
  status: { type: String, enum: ["pending", "approved", "suspended", "revoked", "expired"], default: "pending", index: true },
  verifiedAt: Date,
  verifiedBy: String,
  trustLevel: { type: String, enum: ["unverified", "verified", "contracted", "operational"], default: "unverified" },
  createdBy: { type: String, required: true },
}, timestamps);
participantSchema.pre("validate", function (next) {
  const owner = Boolean(this.ownerUserId);
  const organization = Boolean(this.organizationId);
  if (owner === organization) return next(new Error("A federation participant must have exactly one ownerUserId or organizationId."));
  if (this.participantType === "device_owner" && !owner) return next(new Error("Device-owner participants must be account-owned."));
  if (this.participantType !== "device_owner" && !organization) return next(new Error("Institutional participants must be organization-owned."));
  next();
});
participantSchema.index({ organizationId: 1, participantType: 1, status: 1 });

const capabilityGrantSchema = new Schema({
  grantRef: { type: String, required: true, unique: true, maxlength: 180 },
  participantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  capability: { type: String, required: true, maxlength: 120, index: true },
  purpose: { type: String, required: true, maxlength: 180 },
  jurisdiction: { type: String, required: true, maxlength: 120 },
  status: { type: String, enum: ["pending", "approved", "suspended", "revoked", "expired"], default: "pending", index: true },
  approvedBy: String,
  approvedAt: Date,
  effectiveAt: Date,
  expiresAt: Date,
  allowedResourceTypes: [{ type: String, maxlength: 80 }],
  dataClasses: [{ type: String, maxlength: 80 }],
  caseRequired: { type: Boolean, default: false },
  consentRequired: { type: Boolean, default: false },
}, timestamps);
capabilityGrantSchema.index({ participantId: 1, capability: 1, status: 1, expiresAt: 1 });

const detectionResourceSchema = new Schema({
  resourceRef: { type: String, required: true, unique: true, maxlength: 180 },
  resourceType: { type: String, required: true, enum: ["owner_device", "ble_beacon", "uwb_anchor", "wifi_gateway", "fixed_gateway", "vehicle_scanner", "field_scanner", "operator_network", "inspection_resource"], index: true },
  participantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  ownerUserId: { type: String, maxlength: 128, index: true },
  organizationId: { type: ObjectId, ref: "InstitutionalPartner", index: true },
  sourceSystem: { type: String, required: true, maxlength: 120 },
  country: { type: String, uppercase: true, minlength: 2, maxlength: 2, required: true },
  jurisdiction: { type: String, required: true, maxlength: 120 },
  capabilities: [{ type: String, maxlength: 120 }],
  status: { type: String, enum: ["pending", "approved", "operational", "unavailable", "suspended", "revoked", "maintenance"], default: "pending", index: true },
  approvedAt: Date,
  approvedBy: String,
  lastHealthAt: Date,
  healthStatus: { type: String, enum: ["unknown", "healthy", "degraded", "offline"], default: "unknown" },
  metadata: { type: Schema.Types.Mixed, select: false },
}, timestamps);
detectionResourceSchema.pre("validate", function (next) {
  const owner = Boolean(this.ownerUserId);
  const organization = Boolean(this.organizationId);
  if (owner === organization) return next(new Error("A detection resource must have exactly one ownerUserId or organizationId."));
  next();
});
detectionResourceSchema.index({ participantId: 1, status: 1, resourceType: 1 });

const federationEventSchema = new Schema({
  eventRef: { type: String, required: true, unique: true, maxlength: 180 },
  correlationRef: { type: String, required: true, maxlength: 180, index: true },
  sourceParticipantId: { type: ObjectId, ref: "FederationParticipant", required: true, index: true },
  targetParticipantId: { type: ObjectId, ref: "FederationParticipant", index: true },
  eventType: { type: String, required: true, maxlength: 120, index: true },
  schemaVersion: { type: String, required: true, maxlength: 32 },
  purpose: { type: String, required: true, maxlength: 180 },
  authorizationRef: { type: String, required: true, maxlength: 180, index: true },
  idempotencyKey: { type: String, required: true, maxlength: 180 },
  payloadDigest: { type: String, required: true, match: /^[a-f0-9]{64}$/i },
  signature: { type: String, required: true, select: false },
  payload: { type: Schema.Types.Mixed, required: true, select: false },
  status: { type: String, enum: ["pending", "accepted", "processing", "delivered", "acknowledged", "failed", "expired", "rejected", "dead_lettered"], default: "pending", index: true },
  expiresAt: { type: Date, required: true, index: true },
  receivedAt: { type: Date, default: Date.now, immutable: true },
  acknowledgedAt: Date,
  failureCode: String,
}, timestamps);
federationEventSchema.index({ sourceParticipantId: 1, idempotencyKey: 1 }, { unique: true });
federationEventSchema.index({ targetParticipantId: 1, status: 1, createdAt: 1 });

export const FederationParticipant: mongoose.Model<Record<string, any>> = mongoose.models.FederationParticipant || mongoose.model("FederationParticipant", participantSchema);
export const FederationCapabilityGrant: mongoose.Model<Record<string, any>> = mongoose.models.FederationCapabilityGrant || mongoose.model("FederationCapabilityGrant", capabilityGrantSchema);
export const DetectionResource: mongoose.Model<Record<string, any>> = mongoose.models.DetectionResource || mongoose.model("DetectionResource", detectionResourceSchema);
export const FederationEvent: mongoose.Model<Record<string, any>> = mongoose.models.FederationEvent || mongoose.model("FederationEvent", federationEventSchema);

export type FederationParticipantDocument = mongoose.Document & {
  _id: Types.ObjectId; participantType: FederationParticipantType; ownerUserId?: string; organizationId?: Types.ObjectId;
  status: FederationLifecycleStatus; country: string; jurisdiction: string;
};
