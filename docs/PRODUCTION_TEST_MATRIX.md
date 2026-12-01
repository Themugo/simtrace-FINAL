# SimTrace Production Test Matrix

This is the minimum release gate for the cleaned architecture. A release is not production-ready until the applicable checks pass in CI and against staging infrastructure.

| Area | Test | Gate |
|---|---|---|
| Web | Vite production build | Required |
| Web | TypeScript type-check | Required |
| Web | Route smoke tests for login, dashboard, devices, intelligence | Required |
| Backend | TypeScript build | Required |
| Backend | Health endpoint | Required |
| Backend | Auth required on all intelligence reads/writes | Required |
| Backend | Organization isolation tests | Required |
| Backend | Cross-organization entity access returns not-found/forbidden | Required |
| Backend | Cross-organization graph traversal is impossible | Required |
| Backend | AI alerts/recommendations are organization-scoped | Required |
| Backend | Production rejects demo/stub authentication | Required |
| Backend | Production rejects missing/placeholder JWT secret | Required |
| Backend | Production requires MongoDB connection configuration | Required |
| Data | Compound organization/entity indexes | Required |
| Data | Cell-tower provider unavailable path fails closed | Required |
| Security | Dependency audit | Required |
| Security | Secret scan | Required |
| E2E | Login -> protected workspace -> intelligence flow | Required |
| E2E | Unauthorized intelligence request | Required |
| E2E | Tenant A cannot read Tenant B data | Required |
| Mobile | Node 22 CI compatibility | Required |

## Test data rule

Synthetic/demo data may be used in development and staging only. Production test runs must use isolated test tenants and explicitly labelled synthetic records; they must never seed demo accounts into a production database.

## Staging execution

Use an isolated staging environment with:

- `STAGING_API_URL` for `scripts/staging-smoke.mjs`.
- `API_BASE_URL` for API Playwright tests.
- `WEB_BASE_URL` for browser route smoke tests.
- `DEMO_MODE=false` in the normal staging environment.

Authenticated staging tests must use a dedicated synthetic test organization and test account; never use a real subscriber or customer dataset.
