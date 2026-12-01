import mongoose, { Schema, Types } from "mongoose";

export type DetectionSource =
  | "ble_beacon"
  | "uwb_anchor"
  | "wifi_observation"
  | "gps_participant"
  | "fixed_gateway"
  | "vehicle_scanner"
  | "field_scanner"
  | "operator_network"
  | "manufacturer_service";

export type DetectionVerification =
  | "unmatched"
  | "candidate"
  | "corroborated"
  | "rejected"
  | "expired";

export interface IDeviceDetectionObservation extends mongoose.Document {
  eventRef: string;
  scannerId: string;
  source: DetectionSource;
  observedIdentifierHash: string;
  identifierScheme: "rotating_beacon" | "provider_reference" | "device_key_hash";
  observedAt: Date;
  receivedAt: Date;
  latitude?: number;
  longitude?: number;
  horizontalAccuracyM?: number;
  rssiDbm?: number;
  rangingDistanceM?: number;
  matchedDeviceId?: Types.ObjectId;
  recoveryCaseId?: Types.ObjectId;
  verification: DetectionVerification;
  confidence: number;
  integrityVerified: boolean;
  consentReference?: string;
  sourceMetadata?: Record<string, unknown>;
}

const schema = new Schema<IDeviceDetectionObservation>({
  eventRef: { type: String, required: true, unique: true, maxlength: 160, index: true },
  scannerId: { type: String, required: true, maxlength: 160, index: true },
  source: {
    type: String,
    required: true,
    enum: ["ble_beacon", "uwb_anchor", "wifi_observation", "gps_participant", "fixed_gateway", "vehicle_scanner", "field_scanner", "operator_network", "manufacturer_service"],
  },
  observedIdentifierHash: { type: String, required: true, minlength: 32, maxlength: 256, select: false },
  identifierScheme: { type: String, required: true, enum: ["rotating_beacon", "provider_reference", "device_key_hash"] },
  observedAt: { type: Date, required: true, index: true },
  receivedAt: { type: Date, default: Date.now, immutable: true },
  latitude: { type: Number, min: -90, max: 90, select: false },
  longitude: { type: Number, min: -180, max: 180, select: false },
  horizontalAccuracyM: { type: Number, min: 0, max: 100000 },
  rssiDbm: { type: Number, min: -150, max: 0 },
  rangingDistanceM: { type: Number, min: 0, max: 10000 },
  matchedDeviceId: { type: Schema.Types.ObjectId, ref: "Device", index: true },
  recoveryCaseId: { type: Schema.Types.ObjectId, ref: "LostDeviceReport", index: true },
  verification: { type: String, enum: ["unmatched", "candidate", "corroborated", "rejected", "expired"], default: "unmatched", index: true },
  confidence: { type: Number, min: 0, max: 1, default: 0 },
  integrityVerified: { type: Boolean, required: true, default: false },
  consentReference: { type: String, maxlength: 160 },
  sourceMetadata: { type: Schema.Types.Mixed, select: false },
}, { timestamps: true, versionKey: false, collection: "device_detection_observations" });

schema.index({ scannerId: 1, eventRef: 1 }, { unique: true });
schema.index({ matchedDeviceId: 1, observedAt: -1, verification: 1 });
schema.index({ recoveryCaseId: 1, observedAt: -1 });
schema.index({ observedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

export const DeviceDetectionObservation =
  (mongoose.models.DeviceDetectionObservation as mongoose.Model<IDeviceDetectionObservation>) ||
  mongoose.model<IDeviceDetectionObservation>("DeviceDetectionObservation", schema);

export default DeviceDetectionObservation;
