# SIMTRACE Commercial Runtime — Operational Runbook

## Release posture

Live payment processing remains disabled. The current implementation supports:
- persisted commercial records;
- customer-approved, time-limited read-only billing support access;
- maker-checker credit-note issuance;
- provider settlement evidence import and matching;
- renewal invoice generation without charging a payment method.

It does **not** claim a provider sandbox transaction, production payment, KRA eTIMS integration, or production certification.

## Database migration order

Apply all existing migrations in timestamp order, including:

1. `20261128010000_commercial_operations.sql`
2. `20261128020000_commercial_runtime_certification.sql`

Use a disposable PostgreSQL database first. Confirm that the deployment's PostgreSQL role and Supabase `auth.uid()` mapping are understood before enabling any direct client-side access. The new commercial tables deliberately have RLS enabled without permissive policies.

## Recurring renewal invoice scheduler

Run this command from a controlled scheduler after migrations and the tax-rule configuration have been verified:

```bash
cd backend
npm run commercial:renewals
```

Optional lookahead:

```bash
COMMERCIAL_RENEWAL_LOOKAHEAD_DAYS=3 npm run commercial:renewals
```

The sweep:
- creates renewal invoices for monthly/yearly subscriptions approaching period end;
- uses a stable idempotency key per subscription and period;
- blocks invoice generation if jurisdiction/tax treatment or an approved effective tax rule is missing;
- marks an expired paid period as `past_due` only when an unpaid renewal invoice exists;
- expires old support-access grants;
- does not charge customers, advance subscription periods, grant entitlements, or automatically suspend accounts.

Schedule a single active runner initially. The database row locks and unique idempotency index protect repeated execution, but production scheduling should still have an operational owner and monitoring.

## Settlement statement import

Authenticated organization billing staff can import provider settlement rows through:

`POST /api/commercial/organization/admin/reconciliation/import`

The request must include a provider, environment, and rows with statement reference, provider transaction ID or provider reference, amount in integer minor units, currency, and provider transaction status.

The import:
- stores source settlement facts as immutable evidence;
- matches only within the authenticated organization and provider;
- reports unmatched, duplicate, amount-mismatch and currency-mismatch rows;
- creates reconciliation exceptions;
- never mutates payment attempts or marks invoices paid.

Do not import a production statement until the provider account and statement provenance are verified.

## Credit notes

Billing staff submit a credit-note request using:

`POST /api/commercial/organization/admin/invoices/:id/credit-notes`

A different authorized billing administrator approves it using:

`POST /api/commercial/organization/admin/credit-notes/:approvalId/approve`

The issued credit note is append-only. The original invoice remains unchanged. This workflow does not itself transfer a refund.

## Customer-approved support access

Platform customer-support staff may request access using:

`POST /api/commercial/support-access/request`

The organization owner/admin approves using:

`POST /api/commercial/support-access/:id/approve`

The support requester can retrieve only the explicitly approved billing summary through:

`GET /api/commercial/support-access/:id/billing-summary`

Access is read-only, restricted to billing summary/invoices/subscription/payment metadata, and expires after 30 minutes. Organization owners/admins can revoke it. It never exposes device locations, family histories, evidence files or institutional case data.

## Required environment separation

- `DATABASE_URL` remains the existing MongoDB connection.
- `POSTGRES_URL` is the canonical commercial PostgreSQL connection.
- Provider secrets must be stored in the deployment secret manager, not in source or the ZIP.
- Sandbox and production provider configurations must remain separate.

## Outstanding production gates

- Apply and verify migrations against disposable PostgreSQL.
- Verify row-level security using the actual deployment roles.
- Complete backend/frontend dependency installation and semantic typechecks.
- Run all unit/integration tests and production builds.
- Execute Playwright customer, finance and support journeys.
- Complete provider-specific sandbox transactions, signed callback verification, failure/replay tests, refunds and statement reconciliation.
- Obtain finance, tax, legal, privacy and provider approvals.
- Independently approve any live payment release.
