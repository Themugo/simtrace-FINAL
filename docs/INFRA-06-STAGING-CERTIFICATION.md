# INFRA-06 — Real Staging Certification & Production Deployment Gate

## Objective
Move SimTrace from static/package validation to evidence-backed staging certification using Node 22, PostgreSQL/Supabase, Redis, the real built application, migration checks, tenant isolation, rollback and operational verification.

## Hard gates
A release is **not approved** unless all mandatory gates pass in the real staging environment:

1. Node.js 22.x.
2. Reproducible dependency installation from committed lockfiles.
3. Web type-check, tests and production build.
4. Backend type-check, tests and production build.
5. PostgreSQL connectivity.
6. All canonical migrations apply successfully.
7. Migration rerun is idempotent.
8. Applied migration checksums match repository files.
9. Canonical table inventory is complete.
10. Redis connectivity and read/write.
11. `/api/health` returns successfully.
12. `/api/ready` returns HTTP 200 with PostgreSQL and Redis ready.
13. Authenticated API smoke tests pass where a staging token is supplied.
14. Cross-organization RLS isolation passes using two temporary staging identities.
15. Backup and restore test passes against a staging backup target.
16. Deployment rollback to a known previous release succeeds and `/api/ready` returns healthy.
17. Operational monitoring/alerting is verified.

## Required staging variables

```text
POSTGRES_URL=<Supabase/PostgreSQL staging connection string>
REDIS_URL=<staging Redis URL>
STAGING_API_URL=https://<staging-api>
STAGING_ACCESS_TOKEN=<short-lived staging test token>
DEMO_MODE=false
NODE_ENV=production
```

## Execute

```bash
nvm use 22
node --version
cd /path/to/simtrace
node scripts/infra06/staging-certify.mjs
```

The script intentionally exits non-zero when mandatory environment, build, database, Redis or API gates fail.

## RLS acceptance
Use temporary test identities only. Never use a production service-role credential for the isolation assertion. User A must not be able to read or modify User B's organization-scoped records.

## Migration policy
Migrations are forward-only after application. Do **not** edit an already-applied SQL migration. INFRA-06 includes a corrective migration for the invalid timestamp columns introduced by the earlier index definitions.

## Rollback policy
Database schema is not rolled back by destructive SQL during an application rollback. Deploy the previous known-good application release and use forward-compatible migrations. Restore the database only under the approved disaster-recovery procedure when data corruption/loss requires it.

## Current certification status
This package contains the executable certification gate and deployment controls. A live staging certificate cannot be issued until the real staging credentials/infrastructure are available and the gate is executed there.

No Sentinel integration is part of INFRA-06.
