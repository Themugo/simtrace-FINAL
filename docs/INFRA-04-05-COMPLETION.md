# SimTrace INFRA-04 & INFRA-05 Completion

## INFRA-04 — Application Integration Validation
- Removed the temporary `PostgresRepository` compatibility facade.
- Removed its public export from the repository barrel.
- Active backend uses the canonical repository registry/domain repositories.
- Active runtime source has no Mongo/Mongoose references.
- Active runtime source has no direct PostgreSQL queries outside the persistence boundary.
- Added a repeatable static persistence-boundary validator.

Validation:
`node scripts/internal/validate-infra04-static.mjs`

Result in this build: PASS, 70 active TypeScript files scanned.

## INFRA-05 — Release Readiness Foundation
- Added `/api/ready` readiness endpoint.
- PostgreSQL readiness performs an actual `select 1` through the database boundary.
- Redis readiness is exposed from the Redis service state.
- Production readiness requires both PostgreSQL and Redis readiness.
- Added graceful Redis and PostgreSQL shutdown.
- Added a release-structure validator.

Validation:
`node scripts/internal/validate-infra05-release.mjs`

Result in this build: PASS.

## Certification boundary
This package is not represented as live-production certified. Full certification still requires a real Node 22 environment with dependencies installed and a staging Supabase/PostgreSQL + Redis environment. The remaining gates include build/type-check, tests, migration execution and rerun, checksum rejection, RLS isolation, Redis failure behavior, deployment/rollback, backup/restore, load and security testing.

Sentinel integration is explicitly out of scope.
