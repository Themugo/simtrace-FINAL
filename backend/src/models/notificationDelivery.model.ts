import mongoose, { Schema, Document } from "mongoose";
export type DeliveryChannel = "email" | "sms" | "push";
export interface INotificationDelivery extends Document { deliveryKey: string; eventId: string; userId: string; channel: DeliveryChannel; status: "pending" | "accepted" | "failed" | "unconfigured"; attempts: number; providerId?: string; lastError?: string; updatedAt: Date; }
const schema = new Schema<INotificationDelivery>({
  deliveryKey: { type: String, required: true, unique: true }, eventId: { type: String, required: true, index: true }, userId: { type: String, required: true, index: true },
  channel: { type: String, enum: ["email", "sms", "push"], required: true }, status: { type: String, enum: ["pending", "accepted", "failed", "unconfigured"], default: "pending", index: true },
  attempts: { type: Number, default: 0 }, providerId: String, lastError: { type: String, maxlength: 300 }, updatedAt: { type: Date, default: Date.now },
}, { versionKey: false });
export const NotificationDelivery = (mongoose.models.NotificationDelivery as mongoose.Model<INotificationDelivery> | undefined) || mongoose.model<INotificationDelivery>("NotificationDelivery", schema);
