# SIMTRACE Database Performance and Isolation Report

**Status:** SOURCE REVIEW COMPLETED; RUNTIME TESTS BLOCKED

## Source findings

- MongoDB/Mongoose is the primary account/device store.
- PostgreSQL is the canonical commercial ledger and now must be configured with TLS in production.
- Production Compose provisions a database-scoped MongoDB application user with only `readWrite` on `simtrace`; root credentials are reserved for initial bootstrap.
- Production startup verifies PostgreSQL connectivity when `POSTGRES_URL` is present.
- SQL migration inventory contains 11 timestamped migrations; Mongo migration tree contains 23 files.
- Existing reports describe RLS-enabled commercial tables, but runtime policy/grant behavior was not independently exercised.

## Runtime work not performed

No MongoDB, PostgreSQL, Redis or Docker service was available. No clean migration, upgrade, query-plan, index, lock contention, connection pool, concurrent transaction, tenant A/B denial or backup/restore test was run.

## Required verification

- Clean MongoDB replica-set provisioning and migration execution.
- Clean PostgreSQL migration and upgrade execution.
- RLS tests with owner, app, restricted and administrative roles.
- Tenant A/B cross-read/write denial matrix for billing, evidence, location, family and institutional records.
- Query plan and index review for high-volume endpoints.
- Connection-pool, lock, deadlock and concurrent callback tests.
- Verified backup restore and RTO/RPO measurement.

No database performance or tenant-isolation certification is granted.
