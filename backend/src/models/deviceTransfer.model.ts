import mongoose, { Schema, Document } from "mongoose";

export type DeviceTransferStatus = "pending" | "accepted" | "confirmed" | "completed" | "cancelled" | "disputed" | "resolved" | "rejected";

export interface IDeviceTransfer extends Document {
  transferId: string;
  deviceId: string; // Kept as a string to preserve the legacy DeviceTransfer collection contract.
  fromUserId?: string;
  userId?: string; // Legacy sender field retained for existing records.
  toUserId: string;
  transferType: "gift" | "sale" | "inheritance" | "other";
  transferDate?: Date;
  salePrice?: number;
  currency?: string;
  paymentMethod?: string;
  paymentReference?: string;
  note?: string;
  reason?: string;
  termsAccepted: boolean;
  status: DeviceTransferStatus;
  fromUserVerified: boolean;
  toUserVerified: boolean;
  fromUserVerifiedAt?: Date;
  toUserVerifiedAt?: Date;
  disputeRaised: boolean;
  disputeRaisedBy?: string;
  disputeReason?: string;
  disputeResolved: boolean;
  disputeResolution?: string;
  resolution?: string;
  createdBy: string;
  updatedBy?: string;
  completedAt?: Date;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IDeviceTransfer>({
  transferId: { type: String, unique: true, index: true },
  deviceId: { type: String, index: true },
  fromUserId: { type: String, index: true },
  userId: { type: String, index: true }, // Existing records used this as the sender/owner field.
  toUserId: { type: String, index: true },
  transferType: { type: String, enum: ["gift", "sale", "inheritance", "other"], default: "other" },
  transferDate: Date,
  salePrice: { type: Number, min: 0 },
  currency: { type: String, maxlength: 8 },
  paymentMethod: { type: String, maxlength: 80 },
  paymentReference: { type: String, maxlength: 200 },
  note: { type: String, maxlength: 500 },
  reason: { type: String, maxlength: 500 },
  termsAccepted: { type: Boolean, default: false },
  status: { type: String, enum: ["pending", "accepted", "confirmed", "completed", "cancelled", "disputed", "resolved", "rejected"], default: "pending", index: true },
  fromUserVerified: { type: Boolean, default: false },
  toUserVerified: { type: Boolean, default: false },
  fromUserVerifiedAt: Date,
  toUserVerifiedAt: Date,
  disputeRaised: { type: Boolean, default: false },
  disputeRaisedBy: String,
  disputeReason: { type: String, maxlength: 500 },
  disputeResolved: { type: Boolean, default: false },
  disputeResolution: { type: String, maxlength: 500 },
  resolution: { type: String, maxlength: 500 },
  createdBy: { type: String },
  updatedBy: String,
  completedAt: Date,
  cancelledAt: Date,
}, { timestamps: true, collection: "devicetransfers" });

schema.index({ deviceId: 1, status: 1 });
schema.index({ fromUserId: 1, status: 1, createdAt: -1 });
schema.index({ userId: 1, status: 1, createdAt: -1 });
schema.index({ toUserId: 1, status: 1, createdAt: -1 });

export const DeviceTransfer =
  (mongoose.models.DeviceTransfer as mongoose.Model<IDeviceTransfer>) ||
  mongoose.model<IDeviceTransfer>("DeviceTransfer", schema);

export default DeviceTransfer;
