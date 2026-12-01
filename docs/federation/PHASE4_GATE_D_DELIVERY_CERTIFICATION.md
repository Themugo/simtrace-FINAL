# Gate D — Durable Delivery and Dead-Letter Operations

**Status: `implemented_unverified` / `blocked_external_dependency` for production delivery**

## Implemented

- Existing transactional outbox metadata and atomic lease claim retained.
- Stale worker lease recovery and expired pending/leased event handling added.
- Bounded exponential retry with jitter and dead-letter classification retained/extended.
- Raw-body HMAC-SHA256 webhook signature verification, timestamp tolerance, request-size bound and constant-time comparison added.

## Not implemented or certified

- No queue broker or durable worker deployment was available.
- No outbound transport adapter or participant destination registry was configured.
- No live receiver ACK, webhook secret rotation or DLQ operator console was exercised.
- No crash/restart/concurrency/queue outage integration tests were run.

## Release condition

Select and deploy queue/worker infrastructure, configure workload identity and outbound TLS, connect real participant endpoints, deploy webhook verification before JSON parsing, then test duplicate publication, worker crash, lease recovery, retry exhaustion, replay, expiry, poison messages, ACK and authorized DLQ replay.
