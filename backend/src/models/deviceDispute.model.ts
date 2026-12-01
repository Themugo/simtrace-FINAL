import mongoose, { Schema, Document, Types } from "mongoose";

export type DeviceDisputeStatus = "open" | "reviewing" | "resolving" | "resolved_owner_confirmed" | "resolved_claimant_confirmed" | "rejected" | "withdrawn";
export interface IDeviceDispute extends Document {
  deviceId: Types.ObjectId;
  reporterId: Types.ObjectId;
  againstUserId?: Types.ObjectId;
  reason: "ownership_conflict" | "unauthorized_access" | "lost_or_stolen" | "incorrect_transfer" | "other";
  description: string;
  evidenceIds: Types.ObjectId[];
  status: DeviceDisputeStatus;
  active: boolean;
  preDisputeStatus?: string;
  assignedReviewerId?: Types.ObjectId;
  reviewerNotes?: string;
  resolutionNote?: string;
  resolvedBy?: Types.ObjectId;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
const schema = new Schema<IDeviceDispute>({
  deviceId: { type: Schema.Types.ObjectId, ref: "Device", required: true, index: true },
  reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  againstUserId: { type: Schema.Types.ObjectId, ref: "User" },
  reason: { type: String, enum: ["ownership_conflict", "unauthorized_access", "lost_or_stolen", "incorrect_transfer", "other"], required: true },
  description: { type: String, required: true, maxlength: 2000 },
  evidenceIds: [{ type: Schema.Types.ObjectId, ref: "DeviceEvidence" }],
  active: { type: Boolean, default: true },
  preDisputeStatus: { type: String, maxlength: 60 },
  status: { type: String, enum: ["open", "reviewing", "resolving", "resolved_owner_confirmed", "resolved_claimant_confirmed", "rejected", "withdrawn"], default: "open", index: true },
  assignedReviewerId: { type: Schema.Types.ObjectId, ref: "User" },
  reviewerNotes: { type: String, maxlength: 3000 },
  resolutionNote: { type: String, maxlength: 1000 },
  resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
  resolvedAt: Date,
}, { timestamps: true, collection: "device_disputes" });
schema.index({ deviceId: 1, active: 1 }, { unique: true, partialFilterExpression: { active: true } });
schema.index({ deviceId: 1, status: 1 });
schema.index({ reporterId: 1, createdAt: -1 });
export const DeviceDispute = (mongoose.models.DeviceDispute as mongoose.Model<IDeviceDispute>) || mongoose.model<IDeviceDispute>("DeviceDispute", schema);
export default DeviceDispute;
