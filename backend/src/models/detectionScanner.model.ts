import mongoose, { Schema } from "mongoose";

/**
 * A participating SIMTRACE installation that has explicitly opted in to background scanning
 * for recovery beacons. The scanner authenticates every upload with its enrollment
 * installation key (ES256); the scanner record adds consent, expiry, suspension,
 * revocation, reputation and rate state. Scanner identity is never disclosed to owners.
 */
const schema = new Schema({
  _id: { type: String, required: true },
  userId: { type: String, required: true, maxlength: 64, index: true },
  installationId: { type: String, required: true, match: /^[0-9a-f-]{36}$/ },
  platform: { type: String, enum: ["android", "ios", "web"], required: true },
  status: { type: String, enum: ["active", "suspended", "revoked", "expired"], required: true, index: true },
  consent: {
    version: { type: String, required: true, maxlength: 60 },
    givenAt: { type: Date, required: true },
    backgroundScanning: { type: Boolean, required: true },
    withdrawnAt: Date,
  },
  capability: { backgroundScan: { type: String, enum: ["supported", "restricted_by_platform", "unsupported", "unknown"], default: "unknown" } },
  registeredAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, index: true },
  renewedAt: Date,
  suspension: { reason: { type: String, maxlength: 500 }, by: String, at: Date },
  revocation: { reason: { type: String, maxlength: 500 }, by: String, at: Date },
  reputation: {
    accepted: { type: Number, min: 0, default: 0 },
    rejected: { type: Number, min: 0, default: 0 },
    score: { type: Number, min: 0, max: 1, default: 0.5 },
  },
  rate: { windowStart: { type: Date, required: true }, count: { type: Number, min: 0, default: 0 } },
  lastObservation: { at: Date, cell: { type: String, maxlength: 12 } },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
}, { versionKey: false, collection: "detection_scanners" });

// One live scanner registration per installation.
schema.index({ installationId: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["active", "suspended"] } } });

export const DetectionScanner = (mongoose.models.DetectionScanner as mongoose.Model<any>) ||
  mongoose.model("DetectionScanner", schema);
export default DetectionScanner;
