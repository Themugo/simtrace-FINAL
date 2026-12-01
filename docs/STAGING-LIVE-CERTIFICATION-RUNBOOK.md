# SimTrace Live Staging Certification Runbook

This runbook executes the exact E2E build against a real staging environment. It is intentionally fail-closed.

## Required environment

Run with Node.js 22.x and npm 10.x. Never use production credentials for certification.

Required variables:

- `STAGING_API_URL` — deployed staging API base URL
- `WEB_BASE_URL` — deployed staging web URL
- `POSTGRES_URL` — dedicated staging PostgreSQL/Supabase connection string
- `REDIS_URL` — dedicated staging Redis URL
- `STAGING_ACCESS_TOKEN` — authenticated staging test user token
- `JWT_SECRET` and other backend secrets configured in the deployment platform, never committed

For tenant isolation testing also provide:

- `STAGING_SECOND_ORG_TOKEN`
- `STAGING_CROSS_ORG_RESOURCE_ID`
- `STAGING_ORGANIZATION_ID` if the authenticated identity response does not expose it

## Gate order

1. Freeze the candidate commit. Do not hot-edit staging.
2. Provision isolated staging PostgreSQL/Supabase and Redis.
3. Apply canonical migrations once; rerun migration command to prove idempotency.
4. Verify migration checksums and required tables/indexes/RLS policies.
5. Deploy backend with `DEMO_MODE=false` and PostgreSQL/Redis only.
6. Deploy web candidate.
7. Run backend type-check/tests/build.
8. Run `scripts/infra09/security-regression.mjs` and `scripts/infra10/ops:release-gate`.
9. Run `scripts/e2e/live-staging-gate.mjs` with read-only checks first.
10. Set `E2E_MUTATIONS=true` only for an isolated disposable staging organization and execute write workflows.
11. Run Playwright against `WEB_BASE_URL` for Chromium, Firefox and WebKit.
12. Verify two-organization negative access tests.
13. Exercise backup and restore on a staging snapshot, then run the recovery drill.
14. Verify audit-chain integrity after mutation tests.
15. Capture logs/metrics/traces and attach the release SHA to the certification record.
16. Only if every required check passes, approve production deployment.

## Do not do

- Do not reconnect MongoDB/Mongoose.
- Do not bypass the repository/persistence boundary.
- Do not disable RLS.
- Do not use production data in test mutations.
- Do not mark blocked checks as passed.
- Do not deploy directly to production before staging certification.
