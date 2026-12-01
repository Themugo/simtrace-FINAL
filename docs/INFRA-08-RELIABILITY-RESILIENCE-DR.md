# INFRA-08 — Reliability, Resilience & Disaster Recovery

## Scope
Durable queues/workers, retry and idempotency controls, dependency degradation, PostgreSQL backup/restore tooling, and controlled recovery drills.

## Design rules
- PostgreSQL/Supabase remains the authoritative system of record.
- Redis/BullMQ is a work transport/cache, not the system of record.
- Jobs must have deterministic business idempotency keys where duplicate execution is possible.
- Retries are bounded and exponential; non-retryable domain failures should be rejected by the owning processor.
- Evidence/media bytes remain in object storage; database recovery restores metadata and references.
- Destructive restore requires explicit confirmation and should target a disposable/staging environment during drills.
- Production recovery must be performed by authorized operators under change control.

## Backup / restore acceptance
1. Produce a custom-format PostgreSQL backup.
2. Verify the archive can be listed before declaring backup success.
3. Restore into a separate disposable database.
4. Apply the current migration set.
5. Run repository smoke tests and RLS isolation tests.
6. Record RPO (maximum accepted data loss) and RTO (maximum accepted recovery time).

## Dependency degradation
- Production PostgreSQL and Redis remain required for readiness.
- A Redis outage must not be treated as healthy; the application must fail readiness rather than silently queueing production work in memory.
- Non-critical integrations may degrade only when their owning feature explicitly supports degraded operation.

## Controlled recovery drill
`scripts/infra08/recovery-drill.mjs` documents the required disposable-environment drill. It does not destroy or restore a live production database automatically.

## Certification status
Static package validation is executable locally. Live staging certification still requires real Node 22, PostgreSQL/Supabase, Redis, deployment credentials, a disposable restore target, and operator-controlled RTO/RPO measurement.
