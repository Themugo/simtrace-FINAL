# INFRA-05 — Release Readiness Foundation

## Objective
Establish a repeatable production-readiness gate without claiming live infrastructure certification.

## Completed
- Added `/api/ready` readiness endpoint.
- Readiness performs a real PostgreSQL `select 1` when invoked.
- Redis readiness is checked from the established Redis connection state.
- Production readiness requires Redis to be ready.
- Added graceful Redis/PostgreSQL shutdown.
- Added static release-structure gate.

## Required staging certification
1. Node 22.x dependency installation.
2. Backend type-check/build.
3. Unit/integration/E2E tests.
4. Supabase migration execution and rerun.
5. Migration checksum tamper test.
6. Cross-organization RLS isolation test.
7. Redis connectivity and failure behavior.
8. `/api/health` and `/api/ready` checks.
9. Deployment/rollback test.
10. Backup/restore verification.
11. Load and security testing appropriate to the production environment.

No Sentinel integration is part of INFRA-04 or INFRA-05.
