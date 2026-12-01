# SIMTRACE — Phase 0 Architecture Reconciliation and Baseline Certification

**Assessment date:** 27 November 2026  
**Baseline:** `simtrace-FINAL-main.zip`  
**Status:** <strong>PHASE 0 OPEN — NOT PRODUCTION CERTIFIED</strong>

## 1. Executive summary

The archive contains a substantial SIMTRACE implementation, but it does not represent one fully connected, reproducibly buildable production application. The source establishes a Vite/React SPA and a modular Express/Mongoose backend as the active runtime pair. A second generation of Next.js artifacts, 77 legacy backend route modules, a large legacy model registry, and deployment instructions from prior iterations remain in the repository.

This working copy aligns the primary frontend/backend/deployment entry points, adds source inventories, closes several fail-open security behaviors, and records the remaining migration work. It does **not** claim that all product workflows are functional. The active backend currently mounts only 16 endpoint declarations; many frontend API path literals refer to endpoints in unmounted legacy route modules. Login is deliberately fail-closed until persisted-user authentication is migrated.

Phase 0 remains open because the root dependency lock cannot be regenerated without npm registry access, dependencies could not be installed, tests/builds could not be executed, production credential rotation cannot be verified from the archive, and no Git metadata was supplied.

## 2. Original architecture findings — verified

1. Root frontend build scripts use Vite; `index.html` loads `src/main.tsx`; `src/main.tsx` renders `src/App.tsx`.
2. `app/**/page.tsx` is currently a page-component library consumed selectively by the SPA. Next.js config/layout files are not the active web runtime.
3. Root Vercel config originally selected Next.js and `.next`, conflicting with the Vite build. It is now aligned to Vite `dist` and SPA fallback.
4. The root npm package manifest and npm lockfile described incompatible dependency generations.
5. An active modular intelligence service imported a nonexistent model path; it has been corrected. The backend build scope is now the active `server.ts` + `src/**/*.ts` runtime; legacy code remains preserved outside that production build until migration.
6. The backend process entry delegates to `backend/src/server.ts`; the active app mounts five modular routers.
7. The active router declares 16 endpoints. `backend/routes/` contains 77 legacy modules with 992 local route declarations, none mounted by the active route registry.
8. The active data layer is Mongoose/MongoDB. Legacy schema/model ownership is split across `backend/db/index.ts`, `backend/models/`, and `backend/src/models/`.
9. The original modular auth controller issued JWTs for synthetic identities; original CORS reflected arbitrary origins; WebSocket allowed anonymous/invalid-token guest behavior and unscoped room joins; the public health endpoint exposed operational details.
10. The original production Compose configuration referenced PostgreSQL and a missing root Dockerfile, inconsistent with the active Mongoose backend and Vite frontend.

## 3. Selected authoritative architecture

| Layer | Decision | Evidence | Status |
|---|---|---|---|
| Web frontend | Vite + React SPA | `package.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `vite.config.ts` | Selected; build not run |
| Backend | Modular Express under `backend/src/` | backend package scripts, `backend/server.ts`, `backend/src/server.ts`, `backend/src/app.ts` | Selected; build not run |
| API routing | `backend/src/routes/index.ts` is the sole active mount registry | Active server imports only this registry | Selected; 16 declarations mounted |
| Database | MongoDB/Mongoose; modular models own active API runtime | `backend/src/config/database.ts`, `backend/src/models/` | Selected for active runtime; legacy migration open |
| Runtime config | `backend/src/config/environment.ts` | Zod validation and normalized config | Hardened in working copy; tests not run |
| Web deployment | Vercel Vite build, `dist` output | `vercel.json` | Aligned; deployment not tested |
| API deployment | Render primary; Railway retained as alternative | `render.yaml` at repository root; `backend/railway.json` alternative | Aligned; deployment not tested |
| Self-hosted deployment | Separate Vite static and Express/Mongo containers behind Nginx | `Dockerfile`, `backend/Dockerfile`, Compose/Nginx config | Added; Docker unavailable for verification |

The formal rationale and rejected alternatives are in `../architecture/ARCHITECTURE-DECISION-RECORD-001.md`.

## 4. Frontend reconciliation results

- Established `src/main.tsx` → `src/App.tsx` as the only active browser entry path.
- Retained the `app/` page tree as source components; did not start a Next.js server.
- Retained local `next/link`, `next/navigation`, and `next/dynamic` compatibility adapters because existing pages import them.
- Updated Vite aliases to use a stable ESM-safe project root.
- Added build-time definitions for four explicitly public browser configuration variables only; backend secrets are not exposed.
- Corrected Vercel framework/output/SPA fallback.
- Corrected the duplicate `/developers` route condition so the developer portal branch is reachable.
- Inventoried 64 route conditions, 89 page files, and 25 page files not currently lazy-imported by the active SPA. Their intended visibility/ownership remains open.
- Static API path scan found 95 unique path literals. Three match active route declarations; this scan includes examples/page content and is not a runtime request count. The central `lib/api.ts` client has 22 unique static paths, of which `/api/auth/login` and `/api/auth/me` match active route declarations.

See `FRONTEND-ARCHITECTURE.md`, `FRONTEND-ROUTE-REGISTRY.md`, and `../audit/FRONTEND-API-CONSUMER-RECONCILIATION.md`.

## 5. Backend reconciliation results

- Established the modular Express app as the active runtime.
- Inventoried all five mounted route modules and 16 active endpoint declarations.
- Inventoried 77 legacy route modules and 992 local declarations. A heuristic auth scan found 792 route-level auth signals, 155 router-level auth signals and 45 declarations with no auth signal detected; the latter are prioritized for manual review, not automatically classified as unauthenticated. Each legacy module is explicitly assigned `INVESTIGATE`; no endpoint was silently deleted or bulk-mounted.
- Restricted global intelligence, AI and live-operations routes to authenticated `super_admin` until tenant/resource-level access control exists.
- Disabled synthetic login token issuance; login now returns 503 until persisted-user verification is migrated.
- Corrected reviewer identity to use the authenticated user ID rather than a hardcoded fallback.
- WebSocket now requires a valid JWT; device/case rooms require signed resource scopes, organization rooms require a matching signed organization claim, and unscoped global events go only to `super_admin`.
- Identified a browser/server realtime event-name mismatch; it remains open and is documented.
- Removed false live-device/alert/queue metrics from the status response; unavailable values are explicitly `null`/`not_configured`.
- Documented the in-memory Redis and queue simulations as non-durable; they are not represented as production Redis/BullMQ integrations.

See `BACKEND-ARCHITECTURE.md`, `API-ROUTE-REGISTRY.md`, `../audit/LEGACY-ROUTE-RECONCILIATION.md`, and `REALTIME-EVENT-REGISTRY.md`.

## 6. Database reconciliation results

- Confirmed active runtime uses Mongoose.
- Identified 102 distinct model declarations in `backend/db/index.ts`, 20 legacy model files, and 14 modular model files.
- Established modular models as the active runtime ownership source and retained legacy model sources for unmounted legacy routes.
- Added a model registry. Explicit model names, source files, logical ID fields and explicit indexes are recorded where source permits; implicit collection names and full legacy schema equivalence are not guessed.
- No collections were dropped, renamed or migrated.

Collection-level confirmation, full schema/index/ref diff and legacy model migration remain open. See `DATABASE-ARCHITECTURE.md` and `DATABASE-MODEL-REGISTRY.md`.

## 7. Security and configuration results

**Corrected in this working copy:**

- Production JWT secret must be explicitly configured and at least 32 characters; no production fallback.
- Production database URI must be MongoDB; conflicting `DATABASE_URL` and `MONGO_URI` are rejected.
- Production browser origins must be explicit; CORS no longer reflects arbitrary origins.
- Global intelligence/AI/live endpoints are super-admin-only pending tenant scope.
- WebSocket guest fallback and arbitrary room joins are removed.
- Health endpoint no longer returns memory/environment detail and returns 503 if MongoDB is disconnected.
- Authentication middleware rejects signed tokens without a valid user identity.
- Vite build exposes only explicitly public variables.

**Still outstanding:**

- Verify rotation of any historically exposed MongoDB credential in the real Git history and deployment secret manager.
- Add persisted user/session/token-version validation to `/api/auth/me` and WebSocket sessions.
- Add persisted organization/device/case membership checks to room subscriptions.
- Complete security review of all legacy route middleware before migration.
- Run dependency audit and penetration/security tests after dependency installation.

See `../security/PHASE-0-SECURITY-BASELINE.md` and `../security/PRODUCTION-ENVIRONMENT-CONTRACT.md`.

## 8. Dependency, build and test results

- Root manifest normalized to `simtrace-frontend@1.0.0`, Node 20.x, Vite build, type-check, Vitest and Playwright scripts.
- Backend package scripts include `start:prod` for compiled `dist/server.js`.
- Backend npm lock root matches its package manifest; offline `npm ci --dry-run` produced a valid install plan.
- Root npm lock remains incompatible with the root manifest. Safe lock regeneration was attempted but registry access timed out. Root `npm ci --dry-run --offline` fails because required package metadata is not cached and the manifest/lock roots disagree.
- The container had Node v22.16.0 while `.nvmrc`/engines specify Node 20.x.
- Actual dependency installation was blocked by unavailable npm cache/registry. No frontend/backend type-check, build, unit test, E2E test, Docker build or deployment is marked passed.
- TypeScript syntax parsing of changed source/test files passed. JSON and YAML parsing passed.

See `../audit/DEPENDENCY-RECONCILIATION.md` and `../audit/PHASE-0-TEST-BASELINE.md`.

## 9. Deployment reconciliation

- Added a root Vite frontend Dockerfile and static Nginx SPA config.
- Added a backend multi-stage Dockerfile that builds TypeScript and runs `dist/server.js`.
- Reworked production Compose to separate frontend/backend and MongoDB services; Nginx proxies `/api` and `/socket.io` to backend and all other paths to the SPA. Redis was removed from Compose because the active backend adapter is process-local and does not connect to Redis.
- Aligned root/backend Render configuration and Railway start/health paths to the modular backend.
- Frontend/backend CI workflows are now reusable components invoked by one central CI pipeline; the prior fake backend deployment echo was removed.
- YAML/JSON configuration parses successfully; no Docker binary or provider access was available for build/deploy verification.
- GitHub branch-protection required check names could not be inspected; update them to the consolidated central workflow checks if the repository currently requires the old standalone workflow names.
- Root Docker/Vercel build remains blocked by the unresolved root npm lockfile.

## 10. Files changed

See `PHASE-0-IMPLEMENTATION-CHANGE-MANIFEST.md` for the full added/modified file list. No original source files were deleted. The original ZIP remains unchanged.

## 11. Outstanding defects

P0/P1 findings are in `SIMTRACE-MASTER-DEFECT-REGISTER.md`. The primary blockers are:

1. Root npm lockfile reconciliation.
2. Production credential rotation verification.
3. Persisted-user authentication migration.
4. Legacy route/API consumer migration.
5. Tenant/resource authorization and realtime event contract completion.
6. Database schema/collection equivalence review.
7. Durable Redis/queue adapter implementation before depending on cross-instance state/background jobs.
8. Actual build/test/browser/container/deployment verification.

## 12. Phase 0 acceptance checklist

| Acceptance criterion | Status | Evidence / reason |
|---|---|---|
| Complete repository baseline documented | PARTIALLY VERIFIED | Static inventory complete; no runtime/Git/provider access |
| Frontend architecture selected and justified | VERIFIED PASS (source decision) | Vite evidence and ADR; build not tested |
| Backend architecture selected and justified | VERIFIED PASS (source decision) | Modular Express evidence and ADR; build not tested |
| One authoritative frontend entry point | VERIFIED PASS (source) | `index.html` → `src/main.tsx` → `src/App.tsx` |
| One authoritative backend runtime | VERIFIED PASS (source) | `backend/server.ts` delegates to modular server |
| Frontend routes inventoried | PARTIALLY VERIFIED | Route conditions inventoried; 25 page files unregistered and runtime tests pending |
| Backend API routes inventoried | PARTIALLY VERIFIED | 16 active declarations and 992 legacy declarations inventoried |
| Legacy route disposition documented | PARTIALLY VERIFIED | Every module marked INVESTIGATE; detailed retain/migrate/retire decision remains domain work |
| Database model ownership established | PARTIALLY VERIFIED | Active modular ownership decided; legacy schema diff/migration open |
| Duplicate schema/initialization risks resolved or assigned | PARTIALLY VERIFIED | Assigned to schema/collection diff; not fully resolved |
| Environment/secrets policy established | VERIFIED PASS (source) | Production contract and validator updated |
| Historical credential rotation verified | NOT TESTED | Requires provider and original Git history |
| Node/dependency requirements reconciled | VERIFIED FAIL / OPEN | Root lockfile mismatch remains |
| Build/test commands documented | VERIFIED PASS (configuration) | Scripts and CI aligned; not executed |
| Automated tests executed | NOT TESTED | Dependencies unavailable |
| P0/P1 defects identified and assigned | VERIFIED PASS | Master defect register |
| ADR supported by evidence | VERIFIED PASS (source) | ADR-001 |
| No unexplained business functionality removed | VERIFIED PASS (working-copy diff) | No original files deleted; login fails closed as explicit security mitigation |
| Git checkpoint created | BLOCKED | Archive has no `.git`; no history fabricated |
| Phase 0 final report produced | VERIFIED PASS | This report |

## 13. Recommendation

**Do not mark Phase 0 complete and do not claim production readiness yet.** The next closure work is to regenerate the root npm lockfile in a network-enabled Node 20 environment, run the full clean install/type-check/build/test suite, and verify production credential rotation. In parallel, the domain migration plan should start with persisted authentication and account lifecycle, then device ownership/recovery, then location/evidence and the remaining API domains.

Phase 1 should begin only after the Phase 0 P0 gates are closed or explicitly accepted as externally blocked with a release decision.
