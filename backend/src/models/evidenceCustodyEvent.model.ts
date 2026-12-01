import mongoose, { Document, Schema, Types } from "mongoose";

export type EvidenceCustodyAction =
  | "SUBMITTED" | "UPLOAD_INTENT_CREATED" | "INTEGRITY_VERIFIED" | "INTEGRITY_FAILED"
  | "SCAN_STARTED" | "SCAN_CLEAN" | "SCAN_INFECTED" | "SCAN_UNAVAILABLE"
  | "VIEWED" | "DOWNLOAD_AUTHORIZED" | "DOWNLOADED" | "SHARED" | "SHARE_REVOKED" | "EXPORTED"
  | "LEGAL_HOLD_APPLIED" | "LEGAL_HOLD_RELEASED" | "RETENTION_EVALUATED" | "DISPOSAL_RECORDED";

export interface IEvidenceCustodyEvent extends Document {
  evidenceId: Types.ObjectId;
  deviceId: Types.ObjectId;
  sequence: number;
  action: EvidenceCustodyAction;
  actorId: string;
  actorRole: string;
  occurredAt: Date;
  serverReceivedAt: Date;
  reason?: string;
  authorizationBasis: string;
  requestId?: string;
  source?: string;
  fileSha256?: string;
  previousEventHash: string;
  eventHash: string;
  metadata: Record<string, unknown>;
}

const schema = new Schema<IEvidenceCustodyEvent>({
  evidenceId: { type: Schema.Types.ObjectId, ref: "DeviceEvidence", required: true, index: true },
  deviceId: { type: Schema.Types.ObjectId, ref: "Device", required: true, index: true },
  sequence: { type: Number, required: true, min: 1 },
  action: { type: String, required: true, enum: ["SUBMITTED","UPLOAD_INTENT_CREATED","INTEGRITY_VERIFIED","INTEGRITY_FAILED","SCAN_STARTED","SCAN_CLEAN","SCAN_INFECTED","SCAN_UNAVAILABLE","VIEWED","DOWNLOAD_AUTHORIZED","DOWNLOADED","SHARED","SHARE_REVOKED","EXPORTED","LEGAL_HOLD_APPLIED","LEGAL_HOLD_RELEASED","RETENTION_EVALUATED","DISPOSAL_RECORDED"] },
  actorId: { type: String, required: true, maxlength: 128 },
  actorRole: { type: String, required: true, maxlength: 80 },
  occurredAt: { type: Date, required: true },
  serverReceivedAt: { type: Date, required: true },
  reason: { type: String, maxlength: 1000 },
  authorizationBasis: { type: String, required: true, maxlength: 300 },
  requestId: { type: String, maxlength: 128 },
  source: { type: String, maxlength: 100 },
  fileSha256: { type: String, match: /^[a-f0-9]{64}$/i },
  previousEventHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  eventHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  metadata: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: false, collection: "evidence_custody_events", strict: "throw" });
schema.index({ evidenceId: 1, sequence: 1 }, { unique: true });
schema.index({ evidenceId: 1, eventHash: 1 }, { unique: true });
export const EvidenceCustodyEvent = (mongoose.models.EvidenceCustodyEvent as mongoose.Model<IEvidenceCustodyEvent>) || mongoose.model<IEvidenceCustodyEvent>("EvidenceCustodyEvent", schema);
