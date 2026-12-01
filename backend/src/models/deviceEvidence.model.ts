import mongoose, { Schema, Document, Types } from "mongoose";
export type DeviceEvidenceStatus = "upload_pending" | "quarantined" | "scan_pending" | "available" | "rejected" | "integrity_failed" | "retention_pending" | "deleted";
export interface IDeviceEvidence extends Document {
  deviceId: Types.ObjectId;
  submittedBy: Types.ObjectId;
  evidenceType: "purchase_receipt" | "manufacturer" | "carrier" | "organization_assignment" | "identity_document" | "other";
  provider: string;
  providerObjectKey: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  idempotencyKey?: string;
  status: DeviceEvidenceStatus;
  malwareScanStatus: "not_configured" | "pending" | "clean" | "infected";
  malwareScan?: { provider?: string; version?: string; scannedAt?: Date; status?: string; detection?: string; failureReason?: string; retryCount?: number; correlationId?: string };
  custodySequence: number;
  custodyHeadHash: string;
  sourceMethod: "web_upload" | "mobile_upload" | "device_capture" | "provider" | "admin_submission";
  sourceCapturedAt?: Date;
  receivedAt: Date;
  legalHold: boolean;
  retentionUntil?: Date;
  retentionClaimedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
const schema = new Schema<IDeviceEvidence>({
  deviceId: { type: Schema.Types.ObjectId, ref: "Device", required: true, index: true },
  submittedBy: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  evidenceType: { type: String, enum: ["purchase_receipt", "manufacturer", "carrier", "organization_assignment", "identity_document", "other"], required: true },
  provider: { type: String, required: true, maxlength: 80 },
  providerObjectKey: { type: String, required: true, select: false },
  originalName: { type: String, required: true, maxlength: 180 },
  mimeType: { type: String, required: true, maxlength: 120 },
  sizeBytes: { type: Number, required: true, min: 1, max: 10485760 },
  sha256: { type: String, required: true, match: /^[a-f0-9]{64}$/i },
  idempotencyKey: { type: String, maxlength: 128, select: false },
  status: { type: String, enum: ["upload_pending", "quarantined", "scan_pending", "available", "rejected", "integrity_failed", "retention_pending", "deleted"], default: "upload_pending", index: true },
  malwareScanStatus: { type: String, enum: ["not_configured", "pending", "clean", "infected"], default: "not_configured" },
  malwareScan: { provider: String, version: String, scannedAt: Date, status: String, detection: String, failureReason: String, retryCount: { type: Number, default: 0 }, correlationId: String },
  custodySequence: { type: Number, default: 0, min: 0 },
  custodyHeadHash: { type: String, default: "0".repeat(64), match: /^[a-f0-9]{64}$/ },
  sourceMethod: { type: String, enum: ["web_upload", "mobile_upload", "device_capture", "provider", "admin_submission"], default: "web_upload" },
  sourceCapturedAt: Date,
  receivedAt: { type: Date, default: Date.now },
  legalHold: { type: Boolean, default: false, index: true },
  retentionUntil: Date,
  retentionClaimedAt: Date,
}, { timestamps: true, collection: "device_evidence" });
schema.index({ deviceId: 1, submittedBy: 1, createdAt: -1 });
schema.index({ deviceId: 1, submittedBy: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });
export const DeviceEvidence = (mongoose.models.DeviceEvidence as mongoose.Model<IDeviceEvidence>) || mongoose.model<IDeviceEvidence>("DeviceEvidence", schema);
export default DeviceEvidence;
