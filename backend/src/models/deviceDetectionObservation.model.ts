import mongoose, { Schema } from "mongoose";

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

/**
 * Authenticated detection telemetry from participating scanners.
 *
 * Telemetry is temporary: unmatched observations carry no observer coordinates and expire via
 * `telemetryExpiresAt`. Observations matched to an ACTIVE recovery case are handed to a durable
 * RecoverySighting (case evidence) and have `telemetryExpiresAt` removed, so the TTL can never
 * delete case-linked evidence. `integrityVerified` is derived server-side from the signed
 * installation request and verified platform attestation; it is never accepted from callers.
 */
export interface IDeviceDetectionObservation extends Omit<mongoose.Document, "_id"> {
  _id: string;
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
  matchedDeviceId?: string;
  recoveryCaseId?: string;
  verification: DetectionVerification;
  confidence: number;
  integrityVerified: boolean;
  consentReference?: string;
  sourceMetadata?: Record<string, unknown>;
  processing?: "pending" | "matched" | "unmatched" | "rejected";
  processingReason?: string;
  riskFlags?: string[];
  credentialId?: string;
  sightingId?: string;
  pendingLocation?: { ciphertext: string; iv: string; tag: string };
  telemetryExpiresAt?: Date;
}

const schema = new Schema<IDeviceDetectionObservation>({
  _id: { type: String, required: true },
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
  // Hex ids of the canonical registry and case (populate casts to their ObjectId _id).
  matchedDeviceId: { type: String, match: /^[a-f0-9]{24}$/, ref: "Device", index: true },
  recoveryCaseId: { type: String, match: /^[a-f0-9]{24}$/, ref: "LostDeviceReport", index: true },
  verification: { type: String, enum: ["unmatched", "candidate", "corroborated", "rejected", "expired"], default: "unmatched", index: true },
  confidence: { type: Number, min: 0, max: 1, default: 0 },
  integrityVerified: { type: Boolean, required: true, default: false },
  consentReference: { type: String, maxlength: 160 },
  sourceMetadata: { type: Schema.Types.Mixed, select: false },
  processing: { type: String, enum: ["pending", "matched", "unmatched", "rejected"], default: "pending", index: true },
  processingReason: { type: String, maxlength: 80 },
  riskFlags: { type: [String], default: [] },
  credentialId: { type: String, maxlength: 64 },
  sightingId: { type: String, maxlength: 64 },
  pendingLocation: {
    type: new Schema({ ciphertext: { type: String, required: true }, iv: { type: String, required: true }, tag: { type: String, required: true } }, { _id: false }),
    select: false,
  },
  telemetryExpiresAt: { type: Date },
}, { timestamps: true, versionKey: false, collection: "device_detection_observations" });

schema.index({ scannerId: 1, eventRef: 1 }, { unique: true });
schema.index({ matchedDeviceId: 1, observedAt: -1, verification: 1 });
schema.index({ recoveryCaseId: 1, observedAt: -1 });
// TTL applies only to documents that carry telemetryExpiresAt (case-linked evidence has none).
// Migration 0002 drops the former `observedAt_1` 90-day TTL, which could delete case evidence.
schema.index({ telemetryExpiresAt: 1 }, { expireAfterSeconds: 0, name: "telemetry_ttl" });

export const DeviceDetectionObservation =
  (mongoose.models.DeviceDetectionObservation as mongoose.Model<IDeviceDetectionObservation>) ||
  mongoose.model<IDeviceDetectionObservation>("DeviceDetectionObservation", schema);

export default DeviceDetectionObservation;
