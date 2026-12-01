# SIMTRACE Phase 9 — Notification Architecture

## Baseline audit

Phase 8 already contained a `Notification` MongoDB model and direct notification writes in the recovery and device-dispute route handlers. The generic `QueueManager` was an in-memory demonstration queue whose worker only waited and logged; it did not persist work or deliver messages. There was no mounted authenticated notifications API in the modular backend route index, despite frontend clients expecting `/api/alerts` and `/api/notification-preferences`.

## Phase 9 architecture

`Domain route / evidence custody transaction -> NotificationOutbox (MongoDB) -> notification worker -> Notification (in-app inbox) -> NotificationDelivery (email/SMS adapter state) -> user acknowledgement / escalation`

- MongoDB is the durable source of truth; no second broker was added.
- Outbox events have unique event IDs, attempt counts, next-attempt times, processing leases, stale-lease recovery and dead-letter status.
- Worker claims are atomic `findOneAndUpdate` operations, suitable for multiple processes sharing the same database.
- Notification records are unique per recipient/event and remain queryable after session changes.
- Email uses the Brevo transactional email HTTP API; SMS uses the Africa's Talking messaging HTTP API.
- External delivery is opt-in per verified channel and credentials are read from environment variables.
- In-app notification is mandatory for safety/security events; preferences cannot disable it.
- Evidence custody notifications are inserted in the same MongoDB transaction as the custody event for selected security-significant actions.
- Recovery and device-dispute route notifications are durably enqueued, but the business mutation and enqueue are not yet in one shared transaction in all route paths.

## Existing integration points

- Lost-device report activation and recovery updates, reviewer assignment, review requests, escalation, rejection, closure.
- Device dispute opening and resolution.
- Evidence submitted, integrity failure, scan infected/unavailable, legal hold applied/released, and export actions when those actions pass through the custody service.

## Explicit boundaries

- Push notifications are not implemented; the current web client does not provide a verified push-token registration/service-worker lifecycle.
- Provider callbacks and delivery-receipt reconciliation are not implemented. Provider acceptance is not represented as handset or mailbox delivery.
- SMS/email retry and delivery attempt state are persisted; provider-side idempotency is not guaranteed. A crash after provider acceptance but before the response is persisted can result in at-least-once duplicate external delivery.
- Escalation currently targets authorized `admin` and `super_admin` users, not a fully configurable multi-step recipient graph.
- The worker processes one outbox record per polling tick per process; tune only after load testing.

## Real-time client delivery

The existing authenticated Socket.IO server now emits a minimal `notification` event only to sockets authenticated as the recipient. The web client connects with the existing SIMTRACE bearer token and updates the global unread badge. Persistent inbox polling remains the recovery path when a client is offline.
