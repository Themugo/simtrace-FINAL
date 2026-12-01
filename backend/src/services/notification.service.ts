import { randomUUID } from "node:crypto";
import { NotificationOutbox } from "../models/notificationOutbox.model.js";

export type NotificationInput = {
  eventType: string; source: string; recipients: string[]; title: string; message: string; actorId?: string; organizationId?: string; resourceId?: string; correlationId?: string; payload?: Record<string, unknown>;
  severity?: "info" | "warning" | "error" | "critical";
  notificationType?: "CASE_ALERT" | "DEVICE_ALERT" | "SECURITY_ALERT" | "SYSTEM_MESSAGE";
  resourceUrl?: string; requiresAcknowledgement?: boolean; escalationAfterSeconds?: number; escalationRole?: string; idempotencyKey?: string;
};

/** Durable enqueue. Call from domain services only after recipient authorization. */
export async function enqueueNotification(input: NotificationInput) {
  const recipients = [...new Set(input.recipients.map(String).filter(Boolean))];
  if (!recipients.length) return { accepted: false, reason: "no_recipients" };
  const eventId = input.idempotencyKey || randomUUID();
  try {
    const record = await NotificationOutbox.create({
      eventId, eventType: input.eventType, version: 1, source: input.source, actorId: input.actorId, organizationId: input.organizationId, resourceId: input.resourceId, correlationId: input.correlationId, payload: input.payload, recipients,
      title: input.title.trim().slice(0, 180), message: input.message.trim().slice(0, 2000),
      severity: input.severity || "info", notificationType: input.notificationType || "SYSTEM_MESSAGE",
      resourceUrl: input.resourceUrl && /^\/(?!\/)/.test(input.resourceUrl) ? input.resourceUrl.slice(0, 300) : undefined, requiresAcknowledgement: Boolean(input.requiresAcknowledgement),
      escalationAfterSeconds: input.escalationAfterSeconds, escalationRole: input.escalationRole,
    });
    return { accepted: true, eventId: record.eventId, duplicate: false };
  } catch (error: any) {
    if (error?.code === 11000) return { accepted: true, eventId, duplicate: true };
    throw error;
  }
}
