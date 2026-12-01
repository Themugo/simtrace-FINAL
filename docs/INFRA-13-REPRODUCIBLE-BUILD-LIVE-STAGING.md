# INFRA-13 — Reproducible Build → Live Staging → Certification

## Scope
INFRA-13 establishes a fail-closed path from reproducible dependency installation to live staging certification. It does not deploy to production and does not integrate Sentinel.

## Required repository state
- Node.js 22.x
- root `package-lock.json`
- `backend/package-lock.json`
- `e2e/package-lock.json`
- PostgreSQL/Supabase as canonical persistence
- Redis for cache/realtime/queues
- no Mongo runtime/deployment dependency

## Local/static gate
```bash
node scripts/infra13-reproducible-build-gate.mjs
```

## Live staging gate
Set real staging values:
- `STAGING_API_URL`
- `WEB_BASE_URL`
- `WEB_BASE_URL`
- `STAGING_ACCESS_TOKEN`

Optional cross-organization isolation variables:
- `STAGING_SECOND_ORG_TOKEN`
- `STAGING_CROSS_ORG_RESOURCE_ID`

Then run:
```bash
node scripts/infra13-live-certify.mjs
```

The command runs dependency installation/build/test gates, the API staging gate, and Playwright browser acceptance against the supplied staging URL.

## Certification rules
A failure in any prerequisite blocks certification. No production deployment is authorized by this script. Backup/restore, RLS isolation, authenticated workflows, realtime behavior, and browser automation must be demonstrated against real staging infrastructure before production release.

## Current environment limitation
The development environment used to prepare this package is Node 22.x and has no project dependencies installed or external staging credentials. Therefore INFRA-13 live certification must not be represented as passed from this environment.

## Staging deployment contract
Render staging should contain two services from the same release source:
- `simtrace-backend-staging`: Node backend, `/api/ready` health check, PostgreSQL/Supabase + Redis secrets.
- `simtrace-web-staging`: static Vite build with `VITE_API_URL` and `VITE_SOCKET_URL` pointing to the staging backend.

The operator must never place database or Redis credentials in browser build variables.
