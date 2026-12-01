import { randomUUID } from "node:crypto";
export type NotificationSeverity = "info" | "warning" | "error" | "critical";
export type NotificationEventType =
  | "account.registered" | "account.verified" | "account.security_changed"
  | "device.registered" | "device.reported_lost" | "device.recovery_updated" | "device.dispute_opened" | "device.dispute_resolved"
  | "tracking.permission_changed" | "tracking.interrupted" | "evidence.submitted" | "evidence.integrity_failed"
  | "evidence.scan_infected" | "evidence.scan_unavailable" | "evidence.legal_hold_applied" | "evidence.legal_hold_released"
  | "evidence.exported" | "notification.escalation" | "system.provider_unavailable" | "system.queue_backlog"
  | "family.invitation" | "family.invitation_accepted" | "family.invitation_rejected"
  | "family.guardian_review_approve" | "family.guardian_review_reject" | "family.permissions_changed"
  | "family.consent_revoked" | "family.relationship_revoked" | "family.checkin_prompt"
  | "family.checkin_confirmed" | "family.checkin_missed" | "family.checkin_escalated";
export interface NotificationDomainEvent<T extends Record<string, unknown> = Record<string, unknown>> {
  eventId: string; eventType: NotificationEventType | string; version: 1; occurredAt: string; source: string;
  actorId?: string; organizationId?: string; resourceId?: string; correlationId?: string; severity: NotificationSeverity; payload: T;
}
export function createNotificationDomainEvent<T extends Record<string, unknown>>(input: Omit<NotificationDomainEvent<T>, "eventId" | "version" | "occurredAt">): NotificationDomainEvent<T> {
  return { ...input, eventId: randomUUID(), version: 1, occurredAt: new Date().toISOString() };
}
