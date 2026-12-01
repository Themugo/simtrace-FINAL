import mongoose, { Schema, Document, Types } from "mongoose";

export interface IDeviceOwnershipClaim extends Document {
  claimantId: Types.ObjectId;
  imeiHash: string;
  identifierLast4: string;
  deviceId?: Types.ObjectId;
  method: "purchase_receipt" | "manufacturer" | "carrier" | "organization_assignment" | "other";
  evidenceReference?: string;
  evidenceIds: Types.ObjectId[];
  status: "pending_manual_review" | "reviewing" | "approved" | "rejected";
  activeClaim: boolean;
  conflictFlag: boolean;
  reviewNote?: string;
  assignedReviewerId?: Types.ObjectId;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IDeviceOwnershipClaim>({
  claimantId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  imeiHash: { type: String, required: true, select: false },
  identifierLast4: { type: String, required: true, minlength: 4, maxlength: 4 },
  deviceId: { type: Schema.Types.ObjectId, ref: "Device", index: true },
  method: { type: String, enum: ["purchase_receipt", "manufacturer", "carrier", "organization_assignment", "other"], required: true },
  evidenceReference: { type: String, maxlength: 500 },
  evidenceIds: { type: [{ type: Schema.Types.ObjectId, ref: "DeviceEvidence" }], default: [] },
  status: { type: String, enum: ["pending_manual_review", "reviewing", "approved", "rejected"], default: "pending_manual_review", index: true },
  activeClaim: { type: Boolean, default: true, index: true },
  conflictFlag: { type: Boolean, default: false, index: true },
  reviewNote: { type: String, maxlength: 500 },
  assignedReviewerId: { type: Schema.Types.ObjectId, ref: "User" },
  reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
  reviewedAt: Date,
}, { timestamps: true, collection: "device_ownership_claims" });

schema.index({ claimantId: 1, imeiHash: 1, activeClaim: 1 }, { unique: true, partialFilterExpression: { activeClaim: true } });
schema.index({ imeiHash: 1, activeClaim: 1 });

export const DeviceOwnershipClaim =
  (mongoose.models.DeviceOwnershipClaim as mongoose.Model<IDeviceOwnershipClaim>) ||
  mongoose.model<IDeviceOwnershipClaim>("DeviceOwnershipClaim", schema);

export default DeviceOwnershipClaim;
