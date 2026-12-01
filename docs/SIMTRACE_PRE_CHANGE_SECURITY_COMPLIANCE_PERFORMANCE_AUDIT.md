# SIMTRACE Pre-Change Security, Compliance and Performance Audit

**Foundation:** `SIMTRACE-FINAL-READINESS-EXECUTION-CHECKPOINT-20261128.zip`
**Expected SHA-256:** `53eae10ec699b04258b396c3d527a286a6776f099a88cd033ec93944a0520833`
**Source checkpoint before this phase:** `54f131c`
**Audit method:** source/configuration review, existing report review, static contract audits and environment inventory. No production system was accessed.

## Foundation verification

- SHA-256 matched the supplied foundation digest.
- Archive extraction was completed into a clean workspace.
- Existing certification reports and gap registers were reviewed before source modifications.
- Source inventory included 17 modular backend route files, 77 preserved legacy backend route files, 100 frontend `page.tsx` routes, 24 mobile screen files, 4 active worker files, 11 SQL migrations and 23 files in the Mongo migration tree.
- Runtime declared by root/backend manifests: Node.js 20.x. Available runtime: Node.js 22.16.0.

## Pre-change findings

| ID | Severity | Finding | Evidence / impact | Pre-change disposition |
|---|---|---|---|---|
| SEC-PRE-01 | High | Modular authentication trusted JWT role claims on some routes | `backend/src/middleware/auth.middleware.ts` populated `req.user.role` from the token; `/api/live` and `/api/intelligence` relied on role authorization without a persisted-account middleware. A demoted administrator could retain a privileged claim until token expiry. | Remediated in this phase; runtime retest blocked. |
| SEC-PRE-02 | High | Disabled/suspended account checks were inconsistent | Some authenticated AI/platform routes did not use `requirePersistedAccount`. | Remediated centrally; runtime retest blocked. |
| SEC-PRE-03 | High | Legacy plaintext user API keys could authenticate personal account routes | `backend/middleware/auth.ts` looked up `User.apiKey`; the legacy auth router is mounted below `/api/auth`, including profile routes. | Removed from personal account authentication; integration retest blocked. |
| SEC-PRE-04 | Medium | Express trusted-proxy setting was not configured | Nginx forwards `X-Forwarded-For`; Express default `trust proxy=false` can cause IP rate limits to key on the reverse proxy rather than the real client. | Bounded hop configuration added; staging verification pending. |
| SEC-PRE-05 | Medium | Active API Helmet CSP was disabled | `contentSecurityPolicy: false` in modular security middleware. | API CSP enabled; frontend CSP still requires a separately tested policy. |
| SEC-PRE-06 | Medium | Dormant legacy security middleware failed open on Redis errors and treated CSRF header presence as validation | `backend/middleware/securityHardening.ts`; functions were not mounted by the active modular app but were unsafe if reused. | Changed to fail closed; runtime not exercised. |
| INF-PRE-01 | High | Production Compose passed MongoDB root credentials to the backend | Backend connected using the Mongo root account. | Dedicated database-scoped app user bootstrap added; not runtime tested. |
| INF-PRE-02 | High | Production Compose did not pass PostgreSQL URL although commercial routes use PostgreSQL | Billing/finance paths could fail at runtime while Mongo-only startup succeeded. | PostgreSQL TLS configuration required and connection checked during startup; not runtime tested. |
| MOB-PRE-01 | High | Production mobile configuration could silently embed localhost endpoints | `mobile/app.config.js` fell back to `localhost` when production build variables were absent. | Production config now rejects missing/non-HTTPS/local endpoints; config behavior tested. |
| PERF-PRE-01 | Medium | k6 scripts targeted an unmounted endpoint and could run 1,000 VUs without a staging safety gate | `/api/imei/check` was not part of the active modular route tree; scripts defaulted to localhost and high load. | Scripts now require explicit staging authorization, synthetic token, HTTPS for remote targets and capped concurrency; no k6 run available. |
| SEC-PRE-07 | Critical release gate | No independent penetration test or DAST evidence | Prior report explicitly recorded no independent assessment. | Still open; external assessor/staging access required. |
| DB-PRE-01 | Critical release gate | No runtime RLS/tenant-isolation or restore evidence | PostgreSQL/MongoDB/Redis/Docker services unavailable. | Still open. |
| DEP-PRE-01 | Critical release gate | Dependency lockfiles do not match manifests | Root, backend and mobile lockfile direct dependency declarations are out of sync; install/build not reproducible from this environment. | Still open; requires network/cache and dependency-owner review. |
| PRIV-PRE-01 | Critical release gate | Kenyan privacy/legal and child-data professional approvals absent | Prior report recorded no signed legal/DPO/DPIA review. | Still open. |
| PERF-PRE-02 | High release gate | No measured staging baseline, load, stress, soak or recovery results | k6 runner and staging stack unavailable. | Still open. |

## Environment constraints confirmed before modification

- `docker`, `psql`, `mongosh`, `redis-cli`, `k6`, `gitleaks`, `trivy`, `semgrep`, `syft`, `grype`, Android SDK/ADB and Xcode were unavailable.
- The `playwright` executable resolved to a Python package, not the project's Node `@playwright/test` runner.
- No provider sandbox credentials, staging tenant accounts, push credentials or physical mobile devices were supplied.
- No actual `.env` files were present in the extracted project.

This pre-change report records the observed source state. It is not a penetration test or legal opinion.
