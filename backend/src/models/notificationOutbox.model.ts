import mongoose, { Schema, Document } from "mongoose";

export type OutboxStatus = "pending" | "processing" | "processed" | "dead_letter";
export interface INotificationOutbox extends Document {
  eventId: string; eventType: string; version: number; source: string; severity: "info" | "warning" | "error" | "critical";
  actorId?: string; organizationId?: string; resourceId?: string; correlationId?: string; payload?: Record<string, unknown>;
  recipients: string[]; title: string; message: string; notificationType: "CASE_ALERT" | "DEVICE_ALERT" | "SECURITY_ALERT" | "SYSTEM_MESSAGE";
  resourceUrl?: string; requiresAcknowledgement: boolean; escalationAfterSeconds?: number; escalationRole?: string;
  status: OutboxStatus; attempts: number; maxAttempts: number; nextAttemptAt: Date; lockedAt?: Date; lockToken?: string;
  lastError?: string; processedAt?: Date; createdAt: Date;
}
const schema = new Schema<INotificationOutbox>({
  eventId: { type: String, required: true, unique: true }, eventType: { type: String, required: true, index: true }, version: { type: Number, default: 1 },
  source: { type: String, required: true }, actorId: String, organizationId: { type: String, index: true }, resourceId: String, correlationId: { type: String, index: true }, payload: { type: Schema.Types.Mixed }, severity: { type: String, enum: ["info", "warning", "error", "critical"], required: true, index: true },
  recipients: { type: [String], required: true, validate: (v: string[]) => v.length > 0 }, title: { type: String, required: true, maxlength: 180 }, message: { type: String, required: true, maxlength: 2000 },
  notificationType: { type: String, enum: ["CASE_ALERT", "DEVICE_ALERT", "SECURITY_ALERT", "SYSTEM_MESSAGE"], required: true }, resourceUrl: { type: String },
  requiresAcknowledgement: { type: Boolean, default: false }, escalationAfterSeconds: { type: Number, min: 30 }, escalationRole: { type: String },
  status: { type: String, enum: ["pending", "processing", "processed", "dead_letter"], default: "pending", index: true }, attempts: { type: Number, default: 0 }, maxAttempts: { type: Number, default: 8 },
  nextAttemptAt: { type: Date, default: Date.now, index: true }, lockedAt: Date, lockToken: String, lastError: { type: String, maxlength: 500 }, processedAt: Date, createdAt: { type: Date, default: Date.now, index: true },
}, { versionKey: false });
schema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
export const NotificationOutbox = (mongoose.models.NotificationOutbox as mongoose.Model<INotificationOutbox> | undefined) || mongoose.model<INotificationOutbox>("NotificationOutbox", schema);
