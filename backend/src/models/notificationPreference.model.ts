import mongoose, { Schema, Document } from "mongoose";
export interface INotificationPreference extends Document {
  userId: string; channels: { sms: boolean; email: boolean; push: boolean; inApp: boolean };
  alertTypes: Record<string, boolean>; quietHours: { enabled: boolean; start: string; end: string; timezone: string }; updatedAt: Date;
}
const schema = new Schema<INotificationPreference>({
  userId: { type: String, required: true, unique: true },
  channels: { sms: { type: Boolean, default: false }, email: { type: Boolean, default: true }, push: { type: Boolean, default: false }, inApp: { type: Boolean, default: true } },
  alertTypes: { type: Schema.Types.Mixed, default: { theft_report: true, sim_swap: true, location_jump: true, fraud_pattern: true, blacklist_ping: true, recovery_update: true, family_safety: true, institutional_governance: true } },
  quietHours: { enabled: { type: Boolean, default: false }, start: { type: String, default: "22:00" }, end: { type: String, default: "07:00" }, timezone: { type: String, default: "Africa/Nairobi" } },
  updatedAt: { type: Date, default: Date.now },
}, { versionKey: false });
export const NotificationPreference = (mongoose.models.NotificationPreference as mongoose.Model<INotificationPreference> | undefined) || mongoose.model<INotificationPreference>("NotificationPreference", schema);
