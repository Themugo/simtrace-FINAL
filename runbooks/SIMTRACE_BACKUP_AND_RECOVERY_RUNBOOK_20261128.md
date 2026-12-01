# SIMTRACE Backup and Recovery Runbook

## Scope

SIMTRACE uses PostgreSQL/Supabase for canonical relational and commercial records, MongoDB/Mongoose for application-domain persistence, Redis for queue/cache infrastructure, and private object storage for evidence/documents. Confirm the actual deployment topology before applying this runbook.

## Backup policy to approve

- PostgreSQL: managed point-in-time recovery plus scheduled encrypted logical backups.
- MongoDB: replica-set-aware backups with oplog continuity or managed point-in-time recovery.
- Redis: treat as reconstructible queue/cache only where proven; do not treat Redis as the system of record.
- Evidence/object storage: versioning or immutable retention where approved, with object hashes and custody metadata backed up separately.
- Secrets: backup/escrow through the approved secret manager; never include secrets in source archives.

## Recovery rehearsal

1. Record backup timestamp, source version, schema migration version and encryption-key references.
2. Restore PostgreSQL into an isolated environment; verify row counts, key constraints, RLS grants/policies and financial totals.
3. Restore MongoDB into an isolated replica set; verify collections, indexes, references and ownership fields.
4. Reconnect a fresh Redis instance and validate workers recover from durable database state.
5. Verify evidence object references and recompute hashes for a sample of stored objects.
6. Run API health checks, tenant-isolation tests, payment reconciliation and notification worker smoke tests.
7. Record recovery time, data-loss window, exceptions and approver.

## Recovery safeguards

- Do not restore a tenant-wide backup over live data without incident commander and data owner approval.
- Do not replay financial webhooks blindly; rely on durable inbox event IDs and idempotent processing.
- Do not automatically resend ambiguous external document or payment actions.
- Do not mark unscanned evidence clean after restore.
- Do not restore revoked access grants as active without explicit review.
- Preserve original audit history and annotate recovery actions.

## Current status

No backup/restore test was executed in this environment. RPO/RTO values remain to be set and approved by the service owner.
