import mongoose, { Schema } from "mongoose";

const policySchema = new Schema({
  _id: { type: String, default: "personal-imei-check-policy" },
  dailyLimit: { type: Number, min: 1, max: 100, default: 5 },
  updatedBy: { type: String },
  updatedAt: { type: Date, default: Date.now },
}, { versionKey: false });

const usageSchema = new Schema({
  userId: { type: String, required: true },
  day: { type: String, required: true },
  used: { type: Number, min: 0, default: 0 },
  updatedAt: { type: Date, default: Date.now },
}, { versionKey: false });
usageSchema.index({ userId: 1, day: 1 }, { unique: true });

export const DeviceVerificationPolicy: mongoose.Model<Record<string, any>> = mongoose.models.DeviceVerificationPolicy || mongoose.model("DeviceVerificationPolicy", policySchema);
export const DeviceVerificationUsage: mongoose.Model<Record<string, any>> = mongoose.models.DeviceVerificationUsage || mongoose.model("DeviceVerificationUsage", usageSchema);
