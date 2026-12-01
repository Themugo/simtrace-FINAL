# Change manifest — Administration & Commercial Operations

## Backend
- `backend/src/routes/commercial.routes.ts` — commercial API, canonical identity bridge, persisted platform/organization role checks, personal organization bootstrap, plan selection, tax review, invoice issuance/read, payment attempts, refunds, provider onboarding and Super Admin overview.
- `backend/src/commercial/money.ts` — exact integer-minor-unit invoice, proration and refund arithmetic; fail-closed entitlement decision helper.
- `backend/src/integration/entitlements.ts` — database-backed commercial module entitlements with baseline core, active/grace-period checks and dependency closure.
- `backend/src/routes/index.ts` — mounts `/api/commercial` in the active modular router.
- `backend/src/db/postgres.ts` — requires `POSTGRES_URL`; no accidental fallback to MongoDB `DATABASE_URL`.
- `backend/src/config/operational-config.ts` — PostgreSQL readiness reflects only `POSTGRES_URL`.
- `backend/__tests__/commercial-money.test.ts` — exact-money and entitlement tests.
- `backend/__tests__/commercial-entitlements.test.ts` — active subscription, grace period, core baseline and module dependency tests.
- `backend/package.json` — `test:commercial` command.

## Database
- `supabase/migrations/20261128010000_commercial_operations.sql` — commercial schema, platform roles, legacy identity bridge, tax/provider/dunning/revenue structures, tenant RLS, append-only and immutable financial triggers.

## Frontend
- `app/admin/commercial/page.tsx` — database-backed commercial dashboard and governed inactive plan creation; organization selector.
- `app/admin/page.tsx` — admin role gate; removed sample KPIs, fabricated customer/audit/health data and placeholder-looking provider secrets; adds commercial link.
- `app/admin/revenue/page.tsx` — redirects to canonical commercial dashboard.
- `app/pricing/page.tsx` — dynamic canonical plan catalogue; no simulated payment success; explicit custom quote and invoice states.
- `app/profile/page.tsx` — canonical subscription, device-limit and invoice history endpoints.
- `src/App.tsx` — registers `/admin`, `/admin/commercial` and `/admin/revenue` SPA routes.
- `lib/api.ts` — commercial endpoint helpers, optional request headers and API error message handling.

## Documentation and verification
- `API_DOCUMENTATION.md` — commercial endpoint registry.
- `docs/COMMERCIAL_OPERATIONS_IMPLEMENTATION.md` — implementation details, setup and release gates.
- `docs/COMMERCIAL_OPERATIONS_GAP_REGISTER.md` — remaining implementation gaps.
- `docs/COMMERCIAL_OPERATIONS_CERTIFICATION.md` — verification results and production decision.
- `scripts/e2e/commercial-static-audit.mjs` — 30-check commercial static contract/security audit.
- `package.json` — `validate:commercial` command.

## Preserved
The foundation's existing AI, institutional, telecom, family safety, evidence, alert/notification, identity and consent/legal-authority modules were not replaced. Existing AI, institutional and runtime static regression audits remain passing.
