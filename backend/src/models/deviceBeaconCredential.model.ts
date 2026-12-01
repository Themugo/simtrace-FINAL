import mongoose, { Schema } from "mongoose";

const wrappedSecretSchema = new Schema({
  ciphertext: { type: String, required: true, maxlength: 200 },
  iv: { type: String, required: true, maxlength: 40 },
  tag: { type: String, required: true, maxlength: 40 },
  kekId: { type: String, required: true, maxlength: 40 },
}, { _id: false });

/**
 * Versioned beacon credential for a protected device. The 32-byte beacon secret is stored only
 * as an AES-256-GCM envelope (wrappedSecret, never selected by default) and is delivered once
 * to the bound installation over a signed request.
 */
const schema = new Schema({
  _id: { type: String, required: true },
  deviceId: { type: String, required: true, match: /^[a-f0-9]{24}$/ },
  ownerId: { type: String, required: true, maxlength: 64 },
  installationId: { type: String, required: true, match: /^[0-9a-f-]{36}$/ },
  keyVersion: { type: Number, required: true, min: 1 },
  algorithm: { type: String, enum: ["SIMTRACE-BEACON-V1"], required: true },
  rotationPeriodSeconds: { type: Number, required: true, min: 60, max: 3600 },
  wrappedSecret: { type: wrappedSecretSchema, required: true, select: false },
  status: { type: String, enum: ["active", "superseded", "revoked", "expired"], required: true, index: true },
  issuedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  graceUntil: Date,
  supersededAt: Date,
  revokedAt: Date,
  revocationReason: { type: String, maxlength: 120 },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
}, { versionKey: false, collection: "device_beacon_credentials" });

schema.index({ deviceId: 1, keyVersion: 1 }, { unique: true });
schema.index({ deviceId: 1 }, { unique: true, partialFilterExpression: { status: "active" }, name: "one_active_credential_per_device" });

export const DeviceBeaconCredential = (mongoose.models.DeviceBeaconCredential as mongoose.Model<any>) ||
  mongoose.model("DeviceBeaconCredential", schema);

/**
 * Resolution index for devices with an ACTIVE recovery case only. Keys are keyed digests of
 * tokens; raw tokens are never stored. Rows expire automatically.
 */
const indexSchema = new Schema({
  _id: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  credentialId: { type: String, required: true },
  deviceId: { type: String, required: true, match: /^[a-f0-9]{24}$/, index: true },
  caseId: { type: String, required: true, match: /^[a-f0-9]{24}$/, index: true },
  epoch: { type: Number, required: true, min: 0 },
  expiresAt: { type: Date, required: true },
}, { versionKey: false, collection: "beacon_token_index" });
indexSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const BeaconTokenIndex = (mongoose.models.BeaconTokenIndex as mongoose.Model<any>) ||
  mongoose.model("BeaconTokenIndex", indexSchema);

export default DeviceBeaconCredential;
