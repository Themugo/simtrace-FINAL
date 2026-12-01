# SIMTRACE Phase 9 — Escalation Runbook

1. A critical event creates a persistent in-app notification with `requiresAcknowledgement` and an `escalationAt` deadline.
2. The recipient acknowledges through `POST /api/alerts/:id/acknowledge`; the operation is scoped to the authenticated recipient and audited.
3. Every 30 seconds, the worker scans due, unacknowledged critical notifications.
4. The worker enqueues one deduplicated escalation event for admin/super-admin recipients and records `escalationSentAt` on the source notification.
5. Administrators inspect `/admin/notifications` and the restricted notification operations API.
6. Dead-letter events and processed events with unconfigured external delivery can be replayed only by admin/super-admin; replay resets unconfigured channel records and is audited. Already accepted channel records are not resent.

If escalation is not triggered, verify MongoDB connectivity, worker process health, `escalationAt`, `acknowledgedAt`, and outbox state. Escalation is currently one-level and is not a substitute for a staffed incident response rota.
