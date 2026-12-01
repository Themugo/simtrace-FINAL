import mongoose, { Schema, Document, Types } from "mongoose";

export type LostReportStatus =
  | "ACTIVE" | "UNDER_REVIEW" | "RECOVERY_REPORTED" | "AWAITING_OWNER_CONFIRMATION"
  | "RECOVERED_CONFIRMED" | "CLOSED" | "WITHDRAWN" | "REJECTED" | "ESCALATED";

export interface ILostDeviceReport extends Document {
  caseReference: string;
  deviceId: Types.ObjectId;
  reporterId: Types.ObjectId;
  verifiedOwnerId: Types.ObjectId;
  classification: "lost" | "suspected_theft" | "confirmed_theft" | "missing" | "compromised";
  description: string;
  lastKnownAt?: Date;
  lastKnownLocation?: { label?: string; latitude?: number; longitude?: number };
  contactPreference?: "in_app" | "email" | "phone";
  evidenceIds: Types.ObjectId[];
  status: LostReportStatus;
  active: boolean;
  previousDeviceStatus: string;
  assignedReviewerId?: Types.ObjectId;
  reviewerNotes?: string;
  resolutionNote?: string;
  caseUpdates: Array<{ submittedBy: Types.ObjectId; submittedAt: Date; message: string; evidenceIds: Types.ObjectId[] }> ;
  recoveryUpdates: Array<{
    submittedBy: Types.ObjectId;
    submittedAt: Date;
    circumstances: string;
    possessionStatus: "owner_possession" | "third_party_possession" | "unknown";
    location?: { label?: string; latitude?: number; longitude?: number };
    evidenceIds: Types.ObjectId[];
  }>;
  history: Array<{ action: string; actorId: Types.ObjectId; fromStatus?: string; toStatus?: string; reason?: string; occurredAt: Date }>;
  closedAt?: Date;
  /** Legal hold: while active, no case-linked evidence (including recovery sightings) may be purged. */
  legalHold?: { active: boolean; reason?: string; setBy?: Types.ObjectId; setAt?: Date; releasedBy?: Types.ObjectId; releasedAt?: Date };
  /** Crowd recovery network search for this case (beacon resolution). */
  networkSearch?: { enabled: boolean; enabledAt?: Date; disabledAt?: Date; disabledReason?: string };
  createdAt: Date;
  updatedAt: Date;
}

const locationSchema = new Schema({
  label: { type: String, maxlength: 160 },
  latitude: { type: Number, min: -90, max: 90 },
  longitude: { type: Number, min: -180, max: 180 },
}, { _id: false });

const schema = new Schema<ILostDeviceReport>({
  caseReference: { type: String, required: true, unique: true, index: true },
  deviceId: { type: Schema.Types.ObjectId, ref: "Device", required: true, index: true },
  reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  verifiedOwnerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  classification: { type: String, enum: ["lost", "suspected_theft", "confirmed_theft", "missing", "compromised"], required: true },
  description: { type: String, required: true, maxlength: 3000 },
  lastKnownAt: Date,
  lastKnownLocation: { type: locationSchema, select: false },
  contactPreference: { type: String, enum: ["in_app", "email", "phone"], default: "in_app" },
  evidenceIds: [{ type: Schema.Types.ObjectId, ref: "DeviceEvidence" }],
  active: { type: Boolean, default: true, index: true },
  status: { type: String, enum: ["ACTIVE", "UNDER_REVIEW", "RECOVERY_REPORTED", "AWAITING_OWNER_CONFIRMATION", "RECOVERED_CONFIRMED", "CLOSED", "WITHDRAWN", "REJECTED", "ESCALATED"], default: "ACTIVE", index: true },
  previousDeviceStatus: { type: String, required: true, maxlength: 60 },
  assignedReviewerId: { type: Schema.Types.ObjectId, ref: "User" },
  reviewerNotes: { type: String, maxlength: 3000 },
  resolutionNote: { type: String, maxlength: 1500 },
  caseUpdates: [{
    submittedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    submittedAt: { type: Date, default: Date.now },
    message: { type: String, required: true, maxlength: 2000 },
    evidenceIds: [{ type: Schema.Types.ObjectId, ref: "DeviceEvidence" }],
  }],
  recoveryUpdates: [{
    submittedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    submittedAt: { type: Date, default: Date.now },
    circumstances: { type: String, required: true, maxlength: 2000 },
    possessionStatus: { type: String, enum: ["owner_possession", "third_party_possession", "unknown"], required: true },
    location: locationSchema,
    evidenceIds: [{ type: Schema.Types.ObjectId, ref: "DeviceEvidence" }],
  }],
  history: [{
    action: { type: String, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    fromStatus: String,
    toStatus: String,
    reason: { type: String, maxlength: 1500 },
    occurredAt: { type: Date, default: Date.now },
  }],
  closedAt: Date,
  legalHold: {
    active: { type: Boolean, default: false, index: true },
    reason: { type: String, maxlength: 500 },
    setBy: { type: Schema.Types.ObjectId, ref: "User" },
    setAt: Date,
    releasedBy: { type: Schema.Types.ObjectId, ref: "User" },
    releasedAt: Date,
  },
  networkSearch: {
    enabled: { type: Boolean, default: false },
    enabledAt: Date,
    disabledAt: Date,
    disabledReason: { type: String, maxlength: 120 },
  },
}, { timestamps: true, collection: "lost_device_reports" });

schema.index({ deviceId:  1, status: 1 });
schema.index({ reporterId: 1, createdAt: -1 });
schema.index({ verifiedOwnerId: 1, status: 1, createdAt: -1 });
schema.index({ deviceId: 1, active: 1 }, { unique: true, partialFilterExpression: { active: true } });

export const LostDeviceReport = (mongoose.models.LostDeviceReport as mongoose.Model<ILostDeviceReport>) ||
  mongoose.model<ILostDeviceReport>("LostDeviceReport", schema);
export default LostDeviceReport;
