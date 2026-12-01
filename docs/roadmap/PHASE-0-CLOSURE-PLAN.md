# SIMTRACE Phase 0 Closure Plan

## Completed in this working copy

1. Established Vite/React SPA as the active frontend based on executable source evidence.
2. Aligned Vercel framework/output and SPA fallback to Vite.
3. Added explicit public environment injection to the Vite build without exposing server secrets.
4. Established `backend/src/` modular Express runtime as the active backend.
5. Inventoried active and legacy API route modules.
6. Inventoried frontend routes and unregistered page modules.
7. Inventoried database model generations.
8. Compared 95 frontend API path literals against active backend routes; identified the small active overlap and documented the legacy API migration gap.
9. Compared browser and server WebSocket event names and documented the realtime contract mismatch.
10. Removed production JWT fallback and made production MongoDB/secret/origin requirements explicit.
11. Replaced permissive CORS reflection with an explicit allowlist.
12. Disabled synthetic login token issuance until persisted authentication is migrated.
13. Corrected the duplicate `/developers` SPA route.
14. Restricted global intelligence, AI and live APIs to `super_admin` pending tenant/resource authorization.
15. Removed anonymous/invalid-token WebSocket fallback and applied signed-scope checks to room subscriptions.
16. Added frontend and backend Dockerfiles, a static SPA server config, and aligned production Compose/Nginx/Render/Railway configuration with Vite + Express + MongoDB.
17. Consolidated frontend/backend checks into reusable workflows called by one central CI pipeline, removed the fake backend deploy echo, and aligned Playwright server ownership with Vite.
18. Hardened the public health endpoint and rejected JWTs without a valid user identity.

## Remaining closure sequence

### P0-A — Dependency reproducibility

- Regenerate root `package-lock.json` from the normalized root `package.json` using npm registry access.
- Run `npm ci` in a clean environment.
- Confirm Node 20.x build and type-check.
- Do not use the stale lockfile for production deployment.

### P0-B — Security verification

- Rotate any exposed MongoDB credential at the provider and verify the old credential is invalid.
- Inspect original Git history for committed secrets; the supplied archive has no `.git`.
- Run new environment, CORS and modular-auth tests.
- Verify production `ALLOWED_ORIGINS`, `FRONTEND_URL`, `DATABASE_URL`/`MONGO_URI`, and `JWT_SECRET` in the deployment secret store.

### P1-A — Backend route and API consumer disposition

- Map every legacy module to business domain, frontend consumer, schema and middleware.
- Use `FRONTEND-API-CONSUMER-RECONCILIATION.md` to migrate the actual frontend API contracts, not only the legacy route files.
- Reconcile realtime event names and resource-scoped subscriptions before re-enabling device/case streams.
- Migrate authentication/account lifecycle first.
- Do not bulk-mount legacy routes.
- Add active API contract tests for every migrated endpoint.

### P1-B — Frontend route closure

- Confirm whether each of the 25 unregistered page modules is intended to be public, authenticated, admin-only, internal or retired.
- Wire approved pages into the active route table.
- Add route smoke tests and test deep-link refresh on Vercel.

### P1-C — Database ownership

- Diff model names, collection names, schema fields, indexes, middleware and refs across legacy and modular model generations.
- Identify the source of truth per domain.
- Plan non-destructive migrations with rollback and backup checks.

## Exit gate

Phase 0 remains OPEN until root dependency installation, type-check, frontend build, backend type-check/build, relevant tests, production secret rotation evidence, and route/model disposition are verified. No Phase 1 implementation should be declared complete before these gates are closed.
