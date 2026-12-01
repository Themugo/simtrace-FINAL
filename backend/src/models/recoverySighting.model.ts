import mongoose, { Schema } from "mongoose";

const encryptedPointSchema = new Schema({
  ciphertext: { type: String, required: true },
  iv: { type: String, required: true },
  tag: { type: String, required: true },
}, { _id: false });

/**
 * Durable, case-linked recovery sighting (evidence). A sighting aggregates authenticated crowd
 * observations of a lost device's beacon in one time bucket and area cell. Its location is the
 * OBSERVER's position near the beacon — never asserted as the device's proven position — and is
 * encrypted at rest. There is deliberately NO TTL index: retention is decided by the retention
 * job from case closure and legal hold.
 */
const schema = new Schema({
  _id: { type: String, required: true },
  caseId: { type: String, required: true, match: /^[a-f0-9]{24}$/ },
  caseReference: { type: String, required: true, maxlength: 80 },
  deviceId: { type: String, required: true, match: /^[a-f0-9]{24}$/, index: true },
  ownerId: { type: String, required: true, maxlength: 64, index: true },
  source: { type: String, enum: ["crowd_ble"], required: true },
  bucketStart: { type: Date, required: true },
  cell: { type: String, required: true, maxlength: 12 },
  firstObservedAt: { type: Date, required: true },
  lastObservedAt: { type: Date, required: true },
  observationCount: { type: Number, required: true, min: 1 },
  distinctScannerCount: { type: Number, required: true, min: 1 },
  scannerDigests: { type: [String], default: [], select: false },
  attestedObservationCount: { type: Number, required: true, min: 0, default: 0 },
  location: { type: encryptedPointSchema, select: false },
  accuracyM: { type: Number, min: 0, max: 100000 },
  locationBasis: { type: String, enum: ["observer_position_near_beacon", "no_observer_position"], required: true },
  confidence: { type: Number, min: 0, max: 1, required: true },
  state: { type: String, enum: ["candidate", "corroborated", "rejected", "withdrawn"], required: true, index: true },
  riskFlags: { type: [String], default: [] },
  notifiedStates: { type: [String], default: [] },
  legalHold: {
    active: { type: Boolean, default: false, index: true },
    reason: { type: String, maxlength: 500 },
    setBy: String,
    setAt: Date,
    releasedAt: Date,
  },
  retention: { caseClosedAt: Date, retainUntil: Date },
  createdAt: { type: Date, required: true },
  updatedAt: { type: Date, required: true },
}, { versionKey: false, collection: "recovery_sightings" });

schema.index({ caseId: 1, bucketStart: 1, cell: 1 }, { unique: true, name: "case_bucket_cell" });
schema.index({ caseId: 1, lastObservedAt: -1 });
schema.index({ "retention.retainUntil": 1, "legalHold.active": 1 });

export const RecoverySighting = (mongoose.models.RecoverySighting as mongoose.Model<any>) ||
  mongoose.model("RecoverySighting", schema);
export default RecoverySighting;
