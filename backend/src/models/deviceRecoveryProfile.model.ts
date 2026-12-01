import mongoose, { Schema } from "mongoose";

/**
 * Canonical recovery profile: one per device in the canonical `devices` registry. It records the
 * owner's explicit, revocable consent for the device to be findable through the SIMTRACE
 * recovery network and binds the device's own installation (the beacon advertiser). It is not
 * a second device registry: identity, ownership and status remain on `devices`.
 */
const schema = new Schema({
  _id: { type: String, required: true },
  deviceId: { type: String, required: true, match: /^[a-f0-9]{24}$/ },
  ownerId: { type: String, required: true, maxlength: 64, index: true },
  status: { type: String, enum: ["protected", "consent_withdrawn", "retired"], required: true, index: true },
  installationId: { type: String, match: /^[0-9a-f-]{36}$/ },
  crowdFindable: {
    consentVersion: { type: String, required: true, maxlength: 60 },
    givenAt: { type: Date, required: true },
    withdrawnAt: Date,
  },
  ownerVerification: {
    method: { type: String, enum: ["verified_ownership", "verified_ownership_and_identifier"], required: true },
    verifiedAt: { type: Date, required: true },
    identifierType: { type: String, maxlength: 40 },
  },
  notificationPreference: { type: String, enum: ["all_sightings", "corroborated_only"], default: "all_sightings" },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
}, { versionKey: false, collection: "device_recovery_profiles" });

schema.index({ deviceId: 1 }, { unique: true });
schema.index({ installationId: 1 }, { unique: true, partialFilterExpression: { installationId: { $type: "string" }, status: "protected" } });

export const DeviceRecoveryProfile = (mongoose.models.DeviceRecoveryProfile as mongoose.Model<any>) ||
  mongoose.model("DeviceRecoveryProfile", schema);
export default DeviceRecoveryProfile;
