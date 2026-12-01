# INFRA-04 — Application Integration Validation

## Objective
Complete the persistence migration boundary across the active SimTrace backend and remove the temporary `PostgresRepository` compatibility facade.

## Completed
- Removed the active legacy facade and its export.
- Repository registry is the canonical persistence entry point.
- Active backend contains no Mongo/Mongoose runtime references.
- Active services/controllers/jobs/websocket code has no direct PostgreSQL access.
- Added static boundary validation.

## Acceptance
`node scripts/internal/validate-infra04-static.mjs`

A real Node 22 dependency install and test run remains required before production certification.
