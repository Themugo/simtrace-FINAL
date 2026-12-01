import mongoose, { Schema } from "mongoose";

export const LOCATION_SCOPES = ["current", "last_known", "history", "updates", "background", "share"] as const;
export type LocationScope = typeof LOCATION_SCOPES[number];
export const CONSENT_STATES = ["NOT_REQUESTED","REQUESTED","PENDING_DEVICE_APPROVAL","GRANTED","DENIED","EXPIRED","REVOKED","SUSPENDED"] as const;

const consentSchema = new Schema({
  deviceId: { type: Schema.Types.ObjectId, ref: "Device", required: true, index: true },
  ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  purpose: { type: String, required: true, enum: ["personal_safety","family_safety","lost_device_recovery","other"], maxlength: 80 },
  purposeDescription: { type: String, maxlength: 500 },
  scopes: [{ type: String, enum: LOCATION_SCOPES }],
  status: { type: String, enum: CONSENT_STATES, required: true, default: "GRANTED", index: true },
  backgroundRequested: { type: Boolean, default: false },
  grantedAt: Date, expiresAt: { type: Date, required: true, index: true },
  revokedAt: Date, revokedBy: Schema.Types.ObjectId,
  history: [{ state: String, actorId: Schema.Types.ObjectId, at: { type: Date, default: Date.now }, reason: String }]
}, { timestamps: true, collection: "location_consents" });
consentSchema.index({ deviceId: 1, recipientId: 1, status: 1 });
export const LocationConsent: mongoose.Model<Record<string, any>> = mongoose.models.LocationConsent || mongoose.model("LocationConsent", consentSchema);

const sessionSchema = new Schema({
  deviceId: { type: Schema.Types.ObjectId, ref: "Device", required: true, index: true },
  ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  consentId: { type: Schema.Types.ObjectId, ref: "LocationConsent", required: true },
  purpose: { type: String, required: true },
  scopes: [{ type: String, enum: LOCATION_SCOPES }],
  status: { type: String, enum: ["ACTIVE","PAUSED","STOPPED","EXPIRED","REVOKED"], default: "ACTIVE", index: true },
  startedAt: { type: Date, default: Date.now }, expiresAt: { type: Date, required: true, index: true },
  stoppedAt: Date, stopReason: String, lastLocationAt: Date,
  idempotencyKey: { type: String, required: true }
}, { timestamps: true, collection: "tracking_sessions" });
sessionSchema.index({ ownerId: 1, deviceId: 1, status: 1 });
sessionSchema.index({ deviceId: 1, ownerId: 1 }, { unique: true, partialFilterExpression: { status: "ACTIVE" } });
sessionSchema.index({ ownerId: 1, idempotencyKey: 1 }, { unique: true });
export const TrackingSession: mongoose.Model<Record<string, any>> = mongoose.models.TrackingSession || mongoose.model("TrackingSession", sessionSchema);

const locationSchema = new Schema({
  deviceId: { type: Schema.Types.ObjectId, ref: "Device", required: true, index: true },
  ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  sessionId: { type: Schema.Types.ObjectId, ref: "TrackingSession", required: true, index: true },
  consentId: { type: Schema.Types.ObjectId, ref: "LocationConsent", required: true },
  coordinatesCiphertext: { type: String, required: true, select: false },
  coordinatesIv: { type: String, required: true, select: false },
  coordinatesTag: { type: String, required: true, select: false },
  accuracyM: { type: Number, min: 0, max: 100000, required: true },
  capturedAt: { type: Date, required: true, index: true }, receivedAt: { type: Date, default: Date.now },
  source: { type: String, enum: ["os_location","gnss","network","wifi","cellular","approved_provider","unknown"], default: "unknown" },
  collectionMethod: { type: String, enum: ["foreground","background","provider"], required: true },
  quality: { type: String, enum: ["HIGH_CONFIDENCE","MODERATE_CONFIDENCE","LOW_CONFIDENCE","STALE","UNVERIFIED"], required: true },
  integrityStatus: { type: String, enum: ["UNVERIFIED","VALIDATED","SUSPICIOUS"], default: "UNVERIFIED" },
  legalHold: { type: Boolean, default: false, index: true },
  idempotencyKey: { type: String, required: true }
}, { timestamps: false, collection: "location_records" });
locationSchema.index({ deviceId: 1, capturedAt: -1 });
locationSchema.index({ sessionId: 1, idempotencyKey: 1 }, { unique: true });
// Retention is enforced by an explicit, auditable job so legal/recovery holds can be respected.
export const LocationRecord: mongoose.Model<Record<string, any>> = mongoose.models.LocationRecord || mongoose.model("LocationRecord", locationSchema);

const eventSchema = new Schema({
  actorId: Schema.Types.ObjectId, deviceId: Schema.Types.ObjectId, action: { type: String, required: true },
  resourceId: String, purpose: String, outcome: String, ipAddress: String, userAgent: String,
  metadata: { type: Schema.Types.Mixed, select: false }, createdAt: { type: Date, default: Date.now, index: true }
}, { collection: "location_access_audits", versionKey: false });
eventSchema.index({ deviceId: 1, createdAt: -1 });
export const LocationAccessAudit: mongoose.Model<Record<string, any>> = mongoose.models.LocationAccessAudit || mongoose.model("LocationAccessAudit", eventSchema);
