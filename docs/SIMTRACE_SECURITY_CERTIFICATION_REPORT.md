# SIMTRACE Security Certification Report

**Phase:** Security, Compliance and Performance Certification
**Foundation SHA-256:** `53eae10ec699b04258b396c3d527a286a6776f099a88cd033ec93944a0520833`
**Decision:** **D — BLOCKED / NOT PRODUCTION CERTIFIED**

## Executive summary

A source-level security review was completed before changes. Confirmed authentication, infrastructure configuration, mobile build-configuration and load-test safety weaknesses were corrected in the working tree. Regression tests and static audit checks were added. Internal static verification passed, but runtime test execution, independent penetration testing, DAST, database/RLS testing, native mobile testing and measured performance testing remain blocked.

This is an engineering remediation checkpoint, not an independent security certification.

## Internal remediation outcomes

- Active modular authentication now requires a persisted session ID, verifies the hashed session record, loads the live persisted account, rejects disabled/suspended/deleted/blocked accounts, checks token-version revocation and uses the persisted role.
- Legacy non-persisted token generation is disabled.
- The personal-account auth middleware no longer accepts plaintext `User.apiKey` as an authentication credential.
- Express trusts only the configured number of reverse-proxy hops; production defaults to one hop for the documented Nginx topology.
- Helmet's default CSP is enabled for API responses. A separate frontend CSP policy remains pending because the production API, Stripe, maps and other browser origins must be validated before narrowing it.
- Dormant legacy Redis throttling and abuse-detection middleware now fail closed when the backing service is unavailable. The legacy CSRF middleware rejects unsafe methods until a session-bound verifier exists; merely supplying a header is no longer treated as validation.
- Production Compose uses a database-scoped MongoDB application user, checks that identity in its healthcheck, requires a TLS-protected PostgreSQL URL and passes an explicit proxy-hop count.
- Production backend startup verifies PostgreSQL connectivity when configured; production environment validation requires PostgreSQL with TLS.
- Production mobile builds reject missing, localhost, loopback and non-HTTPS API/socket endpoints.
- k6 profiles require explicit staging authorization, a dedicated synthetic bearer token, HTTPS for non-local targets, reject known production hostnames and cap concurrency at 250 VUs.
- GitHub security workflow now performs full dependency audits, Gitleaks secret scanning and CodeQL analysis, and production deployment depends on that security job.

## Verification summary

- 19 project validation scripts were executed: **292 static checks passed, 0 failed**; production preflight had **1 blocked** Node-version check.
- Authentication decision helper: 9/9 direct behavior checks passed.
- Mobile production configuration: 3/3 direct behavior checks passed.
- TypeScript/TSX syntax transpilation: 1,257 files, 0 syntax diagnostics.
- JavaScript syntax: 64 files, 0 errors.
- JSON parsing: 50 files, 0 errors.
- Mongo init shell syntax: passed.
- GitHub workflow and Compose YAML syntax parsing: passed.
- High-confidence heuristic secret scan: 1,934 files scanned, no actual `.env` files and no matching private-key/live-secret patterns.

These checks do not prove runtime security.

## Runtime and independent checks not completed

- Vitest tests: unavailable (`vitest: not found`).
- Vite build: unavailable (`vite: not found`).
- Backend build/typecheck: blocked by missing `@types/node` and dependencies.
- Root semantic typecheck: blocked by missing React, Node and test type declarations.
- Dependency installation: offline root install failed because `@google/genai` was not cached; backend install failed because `@types/pg` was not cached. Manifests and lockfiles are out of sync across root, backend and mobile workspaces.
- npm audit offline reported zero advisories against available lock data, but this is not a complete dependency audit because lockfiles do not fully represent declared manifests.
- No authenticated DAST, penetration test, fuzzing, database runtime test, tenant isolation, backup restore, browser E2E, Android/iOS build, physical-device test or k6 run was performed.
- No accountant, Kenyan tax professional, legal counsel, DPO/privacy professional, provider or independent security assessor sign-off was supplied.

## Release decision

Do not deploy this candidate to production. Keep `COMMERCIAL_LIVE_PAYMENTS_ENABLED=false`. Resolve the lockfile/install blocker, run full runtime tests on staging, complete independent penetration testing and retest, verify database isolation and restore, complete privacy/legal reviews and execute measured performance testing before any release decision.
