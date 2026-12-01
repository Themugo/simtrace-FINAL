# SIMTRACE Master Defect Register — Phase 0

| ID | Severity | Finding | Evidence | Status | Next action |
|---|---|---|---|---|---|
| ST-P0-001 | P0 | Root npm lockfile does not match active Vite/React manifest | `package.json` vs original `package-lock.json`; offline install cannot resolve declared packages | OPEN / BLOCKED | Regenerate and commit lockfile with registry access; then clean install/build |
| ST-P0-002 | P0 | Production JWT secret had hardcoded fallback | `backend/src/config/environment.ts` | FIXED IN WORKING COPY | Verify with new environment tests and production config |
| ST-P0-003 | P0 | CORS accepted arbitrary browser origins | `backend/src/middleware/security.middleware.ts` | FIXED IN WORKING COPY | Verify with new tests and deployed allowlist |
| ST-P0-004 | P0 | Active login minted tokens for synthetic users | `backend/src/controllers/auth.controller.ts` | FIXED BY FAIL-CLOSED BEHAVIOR | Phase 1 must migrate persisted authentication before login is re-enabled |
| ST-P0-005 | P0 | Historical MongoDB credential exposure/rotation not verifiable | Prior audit history; ZIP excludes `.git` and no secret manager access | NOT TESTED | Rotate at database provider; inspect Git history in original clone and deployment secrets |
| ST-P0-006 | P0 | WebSocket accepted anonymous/invalid-token guests and arbitrary resource room joins | `backend/src/websocket/socket.server.ts` | FIXED BY FAIL-CLOSED / CLAIM-SCOPED ACCESS | Add persisted membership/session validation in Phase 1 |
| ST-P0-007 | P0 | Deployment referenced missing Dockerfiles and PostgreSQL despite the active Mongoose/Vite architecture | `Dockerfile`, `backend/Dockerfile`, `docker-compose.production.yml`, `nginx.conf` | CONFIGURATION ADDED / BUILD NOT TESTED | Regenerate root lockfile, then build and smoke-test both images |
| ST-P0-008 | P0 | Active intelligence graph service imported a nonexistent model path | `backend/src/services/intelligenceGraph.service.ts` | FIXED IN WORKING COPY | Confirm with backend type-check/build when dependencies are available |
| ST-P1-001 | P1 | 77 legacy route modules / 992 declared endpoints are unmounted | `backend/routes/` vs `backend/src/routes/index.ts` | INVENTORIED; MIGRATION OPEN | Assign each module to domain owner and migrate only after security/data contract review |
| ST-P1-002 | P1 | Registration, password reset and verification are absent from active modular auth router | `backend/src/routes/auth.routes.ts`; legacy `backend/routes/auth.ts` has flows | OPEN | Phase 1 controlled migration |
| ST-P1-003 | P1 | Root CI workflows previously duplicated checks and referred to inconsistent Next/Vite scripts | `.github/workflows/*`, `package.json` | WORKFLOW CONSOLIDATION FIXED; ROOT LOCK BLOCKED | Run central CI after lockfile generation; verify GitHub branch-protection required check names |
| ST-P1-004 | P1 | 25 page files are not lazy-imported by active SPA router | `app/**/page.tsx` vs `src/App.tsx` | INVENTORIED | Confirm intended pages and wire only approved routes |
| ST-P1-005 | P1 | Intelligence, AI and live operations were globally exposed without tenant scoping | `backend/src/routes/{intelligence,ai,live}.routes.ts` | MITIGATED: super_admin-only | Implement tenant/resource authorization before widening roles |
| ST-P1-006 | P1 | `/api/auth/me` trusts JWT claims without persisted user/session check | `backend/src/controllers/auth.controller.ts`, auth middleware | OPEN | Phase 1 persisted user/session/tokenVersion enforcement |
| ST-P1-007 | P1 | Redis and job queue implementations are in-memory simulations, not durable Redis/BullMQ services | `backend/src/config/redis.ts`, `backend/src/jobs/queues.ts` | OPEN | Replace only with real adapter after queue contracts and retry semantics are tested |
| ST-P1-008 | P1 | Live operations device/alert and queue metrics were hardcoded/simulated | `backend/src/controllers/live.controller.ts`, `backend/src/jobs/queues.ts` | MITIGATED: reports unavailable until real adapters exist | Implement actual data sources and durable queue adapter |
| ST-P1-009 | P1 | Static scan found 95 unique frontend API path literals; 3 match active modular route declarations | `docs/audit/FRONTEND-API-CONSUMER-RECONCILIATION.md` | INVENTORIED; MIGRATION OPEN | Migrate domain APIs in dependency order; do not bulk-mount legacy routes |
| ST-P1-010 | P1 | Frontend and backend WebSocket event names/contracts do not match | `components/LiveMap.tsx`, `components/ToastProvider.tsx`, `backend/src/websocket/socket.server.ts` | OPEN | Define one typed realtime event contract and implement scoped subscriptions |
| ST-P1-011 | P1 | Static scan found 45 legacy route declarations with no auth middleware signal | `docs/audit/legacy-route-declarations.csv` | REVIEW REQUIRED; not proof of unauthenticated access | Inspect route/controller policy before any migration or mount |
| ST-P2-001 | P2 | Manual SPA router has duplicate route aliases | `src/App.tsx` | FIXED IN WORKING COPY | Add route smoke tests for `/developer` and `/developers` |
| ST-P2-002 | P2 | Next compatibility artifacts and inactive layout remain in repository | `next.config.ts`, `next-env.d.ts`, `app/layout.tsx` | DOCUMENTED / RETAINED | Remove only after verifying no required deployment/build consumer |
| ST-P2-003 | P2 | Frontend build-time env uses historical `process.env.NEXT_PUBLIC_*` names | app/components/lib source | COMPATIBILITY SHIM ADDED | Migrate gradually to typed `import.meta.env` config |
| ST-P2-004 | P2 | Legacy and modular model generations coexist | `backend/db/index.ts`, `backend/models/`, `backend/src/models/` | INVENTORIED | Schema/collection diff and ownership migration plan |
| ST-P2-005 | P2 | Public health endpoint exposed process memory and environment details and returned HTTP 200 while DB was down | `backend/src/controllers/health.controller.ts` | FIXED IN WORKING COPY | Add readiness contract test after backend dependencies are installed |
| ST-P2-006 | P2 | Sentry helpers exist only in legacy backend/Next artifacts; active Vite/modular runtime has no SDK initialization | `src/`, `backend/src/` | OPEN | Add monitored error reporting with PII scrubbing and alert tests |
| ST-P3-001 | P3 | Root HTML title still reflected starter template | `index.html` | FIXED IN WORKING COPY | Verify visual metadata on deployed site |

Severity is based on likely release impact, not a claim that production has been exploited.


## Phase 2 — Device registration and ownership (2026-11-27)

| ID | Priority | Defect / work item | Status | Evidence / next action |
|---|---|---|---|---|
| ST-P2-001 | P0 | Active Phase 1 login remains fail-closed (503); device APIs cannot be certified end-to-end for normal users | VERIFIED FAIL | Complete persisted authentication/session lifecycle before production rollout. |
| ST-P2-002 | P0 | Dependency install/build/test execution unavailable due npm registry DNS failure | BLOCKED BY EXTERNAL DEPENDENCY | Restore registry access; run root/backend clean installs, type-checks, builds and tests. |
| ST-P2-003 | P1 | Existing IMEI/serial fields remain plaintext for legacy compatibility | VERIFIED FAIL | Design encryption migration and update all legacy consumers before retiring raw fields. |
| ST-P2-004 | P1 | Production DEVICE_IDENTIFIER_HMAC_KEY not provisioned/verified | BLOCKED BY EXTERNAL DEPENDENCY | Provision a dedicated 32+ character secret in each environment; run hash backfill dry-run first. |
| ST-P2-005 | P1 | Evidence upload/storage provider and provider adapters are not configured | BLOCKED BY EXTERNAL DEPENDENCY | Integrate approved private evidence storage and real carrier/manufacturer verification only where authorized. |
| ST-P2-006 | P1 | Phase 2 route integration tests added but not executed | NOT TESTED | Run `cd backend && npm test -- device-ownership.routes.test.ts device-identifier.test.ts` after installation. |
| ST-P2-007 | P1 | Legacy device records do not yet have HMAC identifier hashes | NOT TESTED | Run `tsx backend/scripts/backfill-device-identifier-hashes.ts` dry-run; review collisions; then authorized `--apply`. |
| ST-P2-008 | P2 | Web/mobile full device workflows and responsive browser tests not executed | NOT TESTED | Run frontend/mobile checks and Playwright at required viewports. |
| ST-P2-009 | P2 | AuditLog database-level immutability and retention controls not verified | NOT TESTED | Define restricted writer/read roles, retention and tamper-evidence policy. |

| ST-P2-010 | P1 | Duplicate Device/DeviceTransfer model registrations across modular and legacy code | VERIFIED PASS (source inspection) | Consolidated Device and DeviceTransfer model registration to one modular definition; legacy imports and seed script reuse the canonical models. |

## Phase 3 — Verified device ownership and authorization (2026-11-27)

| ID | Priority | Defect / work item | Status | Evidence / next action |
|---|---|---|---|---|
| ST-P3-001 | P0 | Active modular auth previously returned 503 and did not use persisted users | MITIGATED IN WORKING SOURCE — NOT RUNTIME VERIFIED | Active auth router now reuses persisted legacy registration/login/verification/password routes and session-backed JWTs. Run `modular-auth.test.ts` and full auth/browser certification. |
| ST-P3-002 | P0 | Auth sessions were not persisted or rotated | IMPLEMENTED IN WORKING SOURCE — NOT TESTED | Session-managed JWT hashes now persist in `user_sessions`; refresh rotates token hash; logout/logout-all/password changes revoke. Execute auth tests and inspect deployment TTL/index behavior. |
| ST-P3-003 | P0 | Ownership dispute workflow and security hold absent | IMPLEMENTED IN WORKING SOURCE — NOT TESTED | New `DeviceDispute` model, one-active-dispute index, `securityHold`, reviewer assignment and resolution; verify concurrent writes and recovery against replica-set MongoDB. |
| ST-P3-004 | P0 | Evidence references were not backed by private evidence records | PARTIALLY IMPLEMENTED — PROVIDERS BLOCKED | New `DeviceEvidence`, storage/scanner contracts, integrity verification and signed-download path. Configure real private storage and malware scanning; current adapters fail closed. |
| ST-P3-005 | P1 | Device authorization rules were embedded in route logic | IMPLEMENTED IN WORKING SOURCE — FULL ROUTE AUDIT PENDING | Added centralized `deviceAuthorization.service.ts`; finish systematic audit of every legacy and modular device operation. |
| ST-P3-006 | P1 | Competing ownership claims were not flagged | IMPLEMENTED IN WORKING SOURCE — NOT TESTED | Active claims from different claimants are flagged; approval is blocked while another active claim remains. Execute route tests. |
| ST-P3-007 | P1 | Reviewer assignment and administrative queues absent | IMPLEMENTED IN WORKING SOURCE — NOT TESTED | Admin UI now includes device verification, claims and dispute queues; execute browser and role-access tests. |
| ST-P3-008 | P1 | Dispute notifications were not connected to the active notification model | PARTIALLY IMPLEMENTED | In-app Notification records are attempted for reporter/current owner. External email/SMS/push delivery is not configured or certified. |
| ST-P3-009 | P0 | Backend dependencies unavailable; semantic type-check and runtime tests cannot run | BLOCKED BY ENVIRONMENT | Node 22.16.0 conflicts with Node 20.x engine; `vitest` absent; `@types/node` absent; npm registry access previously returned `EAI_AGAIN`. Restore Node 20 and registry, resolve root React manifest/lock mismatch, clean-install and certify. |
| ST-P3-010 | P1 | Multi-collection dispute/transfer/audit operations lack verified ACID transaction behavior | OPEN | Current code uses conditional state transitions but not a cross-collection transaction. Validate replica-set support, transaction behavior and reconciliation before production. |
| ST-P3-011 | P1 | AuditLog database-level immutability and retention are unconfigured | OPEN | Restrict database write/update/delete privileges, define retention and tamper-evidence. |
| ST-P3-012 | P1 | IMEI/serial encryption-at-rest and production HMAC key provisioning remain open | OPEN | Preserve legacy compatibility while implementing a reviewed encryption migration; provision and verify `DEVICE_IDENTIFIER_HMAC_KEY`. |
| ST-P3-013 | P1 | Manufacturer, retailer and carrier verification adapters absent | OPEN / EXTERNAL DEPENDENCY | Configure authorized provider onboarding and signed callback/retry/replay controls. No independent verification is claimed. |
| ST-P3-014 | P2 | Mobile dispute/evidence UI and full responsive certification not complete | OPEN | Implement provider-backed mobile evidence upload after provider selection; test mobile and browser workflows. |

### Phase 3 verification note

23/23 changed TypeScript/TSX files passed syntax-only transpilation. Backend type-check stopped at `TS2688` because `@types/node` is unavailable. Backend Vitest command returned `vitest: not found` (exit 127). No production build, database integration run, browser test, mobile test or Docker build is claimed as passed.
