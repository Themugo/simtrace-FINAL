# SIMTRACE Production Deployment Runbook — Release Blocked

**Do not deploy this checkpoint to production.** This runbook is a gated procedure for a future approved release.

## Pre-deployment gates

1. Resolve all critical/high items in `docs/SIMTRACE_FINAL_GAP_REGISTER.md`.
2. Use the exact approved Node.js 20.x runtime and clean lockfile installation.
3. Complete semantic typecheck, unit/integration tests and production build.
4. Complete PostgreSQL/MongoDB/Redis migration, RLS, tenant-isolation, concurrency and restore tests in staging.
5. Complete provider sandbox certification and reconcile authentic settlement statements.
6. Complete browser E2E and responsive tests, Android/iOS builds and physical-device tests.
7. Obtain accountant, Kenyan tax professional, legal/privacy, independent security, provider and release-owner approvals.
8. Confirm environment separation, TLS, secrets, storage, monitoring, worker and rollback configuration.

## Protected payment setting

`COMMERCIAL_LIVE_PAYMENTS_ENABLED=false`

Do not change this setting until all ten release gates in `SIMTRACE_RELEASE_CHECKLIST.md` have actual evidence and the release owner explicitly authorizes activation.

## Deployment procedure after approval

- Pin the approved artifact digest and deployment configuration.
- Verify database backup and restore readiness.
- Apply reviewed migrations through the approved change process.
- Deploy to staging first and run smoke/E2E checks.
- Confirm health checks, logs, queue depth, webhook delivery and alerts.
- Obtain release-owner approval before production promotion.
- Use a controlled rollout and monitor error, payment, notification and security metrics.
- Roll back application deployment if health gates fail; use only reviewed forward-recovery procedures for irreversible database migrations.

## Current state

No production deployment, migration or live payment was performed in this execution.
