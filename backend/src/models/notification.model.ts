import mongoose, { Schema, Document } from "mongoose";
export type NotificationType = "CASE_ALERT" | "DEVICE_ALERT" | "SECURITY_ALERT" | "SYSTEM_MESSAGE";
export type NotificationPriority = "low" | "medium" | "high" | "critical";
export interface INotification extends Document {
  userId: string; organizationId?: string; type: NotificationType; title: string; message: string; priority: NotificationPriority;
  read: boolean; createdAt: Date; eventId?: string; eventType?: string; resourceUrl?: string; requiresAcknowledgement?: boolean; acknowledgedAt?: Date;
  escalationAt?: Date; escalationSentAt?: Date; escalationRole?: string; delivery?: { email?: string; sms?: string };
}
const notificationSchema = new Schema<INotification>({
  userId: { type: String, required: true, index: true }, organizationId: { type: String, index: true },
  type: { type: String, enum: ["CASE_ALERT", "DEVICE_ALERT", "SECURITY_ALERT", "SYSTEM_MESSAGE"], required: true, index: true },
  title: { type: String, required: true, maxlength: 180 }, message: { type: String, required: true, maxlength: 2000 },
  priority: { type: String, enum: ["low", "medium", "high", "critical"], default: "medium", index: true }, read: { type: Boolean, default: false, index: true },
  createdAt: { type: Date, default: Date.now, index: true }, eventId: { type: String, index: true }, eventType: { type: String, index: true }, resourceUrl: String,
  requiresAcknowledgement: { type: Boolean, default: false }, acknowledgedAt: Date, escalationAt: Date, escalationSentAt: Date, escalationRole: String,
  delivery: { email: String, sms: String },
}, { timestamps: false });
notificationSchema.index({ userId: 1, eventId: 1 }, { unique: true, partialFilterExpression: { eventId: { $type: "string" } } });
notificationSchema.index({ userId: 1, read: 1, createdAt: -1 });
export const NotificationModel = (mongoose.models.Notification as mongoose.Model<INotification> | undefined) || mongoose.model<INotification>("Notification", notificationSchema);
