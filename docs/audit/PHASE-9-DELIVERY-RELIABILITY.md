# SIMTRACE Phase 9 — Delivery Reliability

## Event processing

The MongoDB outbox is durable and indexed by status/next attempt. `eventId` is unique. Workers claim a pending event atomically, increment attempts and attach a lease token. Expired processing leases are reclaimed after two minutes. Successful processing becomes `processed`; failures use exponential backoff with jitter and become `dead_letter` after eight attempts.

## Idempotency

- Outbox events use unique caller-supplied idempotency keys or generated UUIDs.
- In-app notification uniqueness is enforced by recipient plus event ID.
- External channel records use unique event/recipient/channel delivery keys.
- Previously accepted or unconfigured channel records are not resent by normal retries.

## Delivery vocabulary

`pending` means not yet attempted; `accepted` means the provider accepted the API request; `unconfigured` means the channel was not eligible/configured; `failed` means the provider request failed. There is no `delivered` status because provider callbacks/reconciliation are not wired in this phase.

## Crash boundary

A process can crash after an external provider accepts a message but before the accepted response is persisted. Since provider idempotency keys are not confirmed for both adapters, a retry can send a duplicate. The system therefore provides durable at-least-once processing, not exactly-once external delivery.

Admins can explicitly replay a processed event whose external delivery was marked `unconfigured` after credentials are provisioned. Replay resets only unconfigured delivery rows; accepted channels are retained to avoid unnecessary duplicates.
