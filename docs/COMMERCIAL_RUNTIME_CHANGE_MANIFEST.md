# Commercial Runtime Restoration — Change Manifest

**Foundation archive:** `SIMTRACE-ADMINISTRATION-COMMERCIAL-OPERATIONS-IMPLEMENTATION-20261128.zip`

## Added

- `supabase/migrations/20261128020000_commercial_runtime_certification.sql`
- `backend/src/commercial/recurringBilling.ts`
- `backend/src/commercial/reconciliation.ts`
- `backend/src/commercial/billingPeriod.ts`
- `backend/scripts/run-commercial-renewal-sweep.ts`
- `backend/__tests__/commercial-reconciliation.test.ts`
- `backend/__tests__/commercial-billing-period.test.ts`
- `scripts/e2e/commercial-runtime-certification-audit.mjs`
- `docs/COMMERCIAL_RUNTIME_OPERATIONAL_RUNBOOK.md`
- `docs/COMMERCIAL_RUNTIME_IMPLEMENTATION_REPORT.md`

## Updated

- `backend/src/routes/commercial.routes.ts`
  - Settlement statement import and tenant-scoped reconciliation matching.
  - Maker-checker credit-note request and issuance.
  - Credited invoice balance and payable balance calculation.
  - Customer-approved, time-limited read-only commercial support access.
- `backend/package.json`
  - `commercial:renewals`
  - expanded `test:commercial`
- `package.json`
  - `validate:commercial-runtime`
- `supabase/migrations/20261128020000_commercial_runtime_certification.sql`
  - additive tables, constraints, RLS, immutable evidence and workflow guards.
- `env.production.template`
  - separate `POSTGRES_URL`;
  - sandbox payment placeholders;
  - live commercial payments disabled by default.
- `API_DOCUMENTATION.md`
- `docs/COMMERCIAL_OPERATIONS_GAP_REGISTER.md`

## Preserved

- Existing authentication and persisted account checks.
- Canonical MongoDB and PostgreSQL identity bridge.
- Existing subscription and entitlement models.
- Existing payment and invoice records.
- Existing notification, family safety, institutional, evidence and AI workflows.
- Existing payment-provider fail-closed release posture.

## Explicitly not represented as completed

- Provider-specific signed webhook verification.
- Live M-Pesa/card/bank payment execution.
- Provider refunds or reversals.
- KRA eTIMS certification.
- Production database migration or RLS verification.
- Full semantic typechecks, complete test suites, production builds or browser certification.
