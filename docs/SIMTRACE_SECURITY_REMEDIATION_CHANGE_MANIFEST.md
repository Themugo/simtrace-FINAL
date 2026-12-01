# SIMTRACE Security Remediation Change Manifest

## Source changes

- `backend/src/security/authenticationFacts.ts` — new pure persisted-account authorization decision helper.
- `backend/src/middleware/auth.middleware.ts` — requires persisted session ID, verifies hashed session, loads persisted account, rejects disabled/suspended/deleted/blocked users, enforces token-version revocation and persisted role.
- `backend/middleware/auth.ts` — rejects legacy plaintext user API-key auth and sessionless JWTs on personal-account routes; removes bypass in session lookup.
- `backend/src/services/auth.service.ts` — disables non-persisted JWT generation; directs callers to session-backed issuance.
- `backend/__tests__/modular-auth.test.ts` — adds role-demotion, suspended-account, token-version, sessionless-token and API-key regression tests plus pure decision cases.
- `backend/__tests__/environment-security.test.ts` — adds production PostgreSQL TLS and trusted-proxy configuration tests.
- `backend/src/__tests__/security.integration.test.ts` — adds CSP and proxy-setting assertions.
- `backend/src/middleware/security.middleware.ts` — enables Helmet default CSP.
- `backend/src/app.ts` — sets bounded Express trusted-proxy hops before rate limiting.
- `backend/src/config/environment.ts` — production requires TLS PostgreSQL URL; defines bounded proxy-hop configuration.
- `backend/src/server.ts` — verifies PostgreSQL connectivity at startup when configured.
- `backend/middleware/securityHardening.ts` — Redis throttling/abuse controls fail closed; CSRF middleware rejects unsafe methods until a session-bound verifier exists.
- `docker-compose.production.yml` — least-privilege Mongo application account, app-user healthcheck, PostgreSQL requirement and proxy hop configuration.
- `mongo-init/01-create-app-user.sh` — provisions database-scoped `readWrite` MongoDB user.
- `mobile/app.config.js` — production HTTPS/non-local API and socket requirement.
- `mobile/.env.example`, `env.production.template`, `env.staging.template`, `.env.example` — updated deployment guidance and DB settings.
- `.github/workflows/security.yml`, `.github/workflows/ci.yml` — dependency audit, Gitleaks, CodeQL and deployment dependency gate.
- `k6/api-stress-test.js`, `k6/load-test.js` — safe staging-only profiles, correct active endpoints and bounded concurrency.
- `scripts/e2e/security-performance-certification-audit.mjs`, root `package.json` — 26 new static contract checks and validation command.
- `app/admin/commercial/page.tsx` — explicit provider status tuple typing for robust TypeScript inference.

## Documentation/evidence

Added pre-change audit, findings register, remediation/retest report, privacy/child-safety/compliance assessments, performance/load/database/mobile/infrastructure/SBOM/reliability reports, final decision, release checklist and machine-readable evidence.
