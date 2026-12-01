# SIMTRACE Phase 9 — Operations

## Startup

The notification worker starts in the backend process after MongoDB connects. It polls the outbox once per second and checks escalations every 30 seconds. Multiple backend processes can share the outbox because claims use atomic MongoDB updates.

## Health/monitoring

Use `GET /api/admin/notification-operations` as an authenticated admin/super-admin. It reports outbox state counts, channel state counts, unread critical notifications, and a redacted list of dead-letter events.

## Recovery

- Retryable provider failures back off exponentially with jitter.
- After eight attempts, the event moves to dead-letter.
- Admins can replay dead-letter events through the controlled replay endpoint.
- Stale worker leases older than two minutes are returned to pending.

## Capacity note

The current worker intentionally processes one outbox record per polling tick. Load testing is required before increasing throughput or worker concurrency. Monitor oldest pending event age and backlog, not just queue counts.
