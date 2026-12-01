# SIMTRACE Administration & Commercial Operations — implementation checkpoint

## Foundation and preservation

This phase extends `SIMTRACE-AI-AND-INTELLIGENCE-IMPLEMENTATION-20261128.zip` and preserves the existing MongoDB identity/device model, canonical PostgreSQL organization/subscription repositories, notification infrastructure, institutional controls, evidence custody and AI governance. It does not create a second user or organization directory.

## Delivered in this checkpoint

- Canonical PostgreSQL migration for commercial plan entitlements, billing profiles, immutable issued invoices and invoice lines, payment attempts/events, refunds, credit notes, reconciliation runs/exceptions, promotions/redemptions, approvals, append-only commercial audit, subscription event history, persisted platform-role grants, provider onboarding records, tax rules, dunning policies and revenue-recognition entries.
- Added plan currency, trial, target-customer and billing interval configuration to the canonical `subscription_plans` catalogue.
- Added authenticated `/api/commercial` routes and mounted them in the active modular API router. Existing persisted Mongo login accounts are linked to canonical PostgreSQL UUID identities by the server using their persisted email/phone; the client cannot choose this mapping. If the user has no organization, a personal organization and owner membership are provisioned. Multiple memberships require an explicit, membership-validated `X-SimTrace-Organization-Id`.
- Platform-wide overview and customer-organization directory require a persisted `super_admin` grant in `platform_user_roles`; organization billing operations require active membership roles from canonical PostgreSQL or a persisted platform grant. The `/access` endpoint resolves UI permissions from these persisted records. JWT role labels alone are not treated as authorization. The admin UI supports explicit organization selection when a user belongs to multiple organizations.
- Plan creation defaults to inactive; activation requires a different administrator from the creator.
- Organization-scoped subscription and invoice views; invoice detail is tenant-scoped.
- Free plan activation records subscription history and materializes plan entitlements. Paid plan selection issues an invoice but does not activate paid entitlements. The existing unified platform module entitlement boundary now reads canonical `license_entitlements` when `POSTGRES_URL` is configured, retains only baseline core modules without an active subscription, enforces dependency closure, and honors only an explicit past-due grace period. It remains separate from role, consent, legal-authority and resource-level checks.
- Invoice creation uses integer minor units and exact `BigInt` arithmetic for fractional quantities. Paid invoice issuance fails closed unless a billing profile has a reviewed jurisdiction/tax classification and a currently effective approved tax rule; tax is computed from basis points with integer arithmetic. No default tax rate is assumed.
- Sandbox payment attempts are idempotent and remain `initiated`; no sandbox attempt marks an invoice paid or activates a subscription.
- Refund requests require a verified successful payment, amount/currency matching, cumulative refund caps and independent approval. Approval does not claim provider execution.
- Provider onboarding records are persisted but disabled; tax rules are created inactive and require independent activation. Billing tax treatment is recorded with a review reference. Paid invoice creation requires a matching, effective, approved tax rule.
- Pricing page reads the published canonical catalogue; the legacy fabricated pricing and payment-success UI was replaced. Customer profile subscription, device-limit and invoice history now read the canonical organization-scoped endpoints. The SPA router registers `/admin`, `/admin/commercial` and `/admin/revenue`.
- Legacy admin revenue page redirects to the canonical commercial dashboard. Sample admin KPI/customer/audit/service-health values and exposed-looking placeholder provider secrets were removed from the legacy admin panel.
- Commercial audit and subscription/payment event ledgers are append-only at database level. Issued invoice facts and invoice line items are protected from in-place edits.
- Added exact-money, proration, refund-limit, dependency closure and fail-closed entitlement unit tests.

## API surface

- `GET /api/commercial/catalog` — public active plan catalogue.
- `GET /api/commercial/admin/overview` — persisted Super Admin overview.
- `GET /api/commercial/admin/plans`, `POST /api/commercial/admin/plans`, `POST /api/commercial/admin/plans/:id/activate` — governed platform plan catalogue operations.
- `GET /api/commercial/admin/customers` — organization directory for Super Admin.
- `/api/commercial/admin/providers` — provider onboarding records only; no live provider activation.
- `/api/commercial/admin/tax-rules` and `/api/commercial/admin/billing-profiles/:organizationId/tax-review` — reviewed tax configuration.
- `/api/commercial/organization/*` — organization-scoped plans, subscription, invoices, payment attempts, billing profile, plan selection, sandbox checkout, invoice issuance, refund request/approval and reconciliation exceptions.

## Migration and privileged bootstrap

Apply `supabase/migrations/20261128010000_commercial_operations.sql` through the existing `scripts/db/apply-migrations.mjs` runner using a dedicated server-side PostgreSQL connection configured as `POSTGRES_URL`. `DATABASE_URL` remains the MongoDB URI in this codebase and must not be reused as the PostgreSQL connection string. Do not use an anon/public key. After the platform owner has signed in and the commercial identity bridge has provisioned the matching `public.users` row, an authorized database operator must identify the correct canonical UUID using a verified email/phone or legacy account mapping and execute a reviewed one-time grant:

```sql
insert into public.platform_user_roles(user_id, role, active)
values ('<VERIFIED_PLATFORM_OWNER_UUID>', 'super_admin', true)
on conflict (user_id, role) do update set active=true, revoked_at=null;
```

The placeholder is not a usable value. Never grant this role from a public endpoint or from a user-controlled JWT claim. The first `/api/commercial/admin/overview` call will create the canonical user mapping but return 403 until this reviewed grant is made.

## Explicit release gates / not certified

- No live Safaricom Daraja, Stripe or bank adapter is activated. Credentials, merchant onboarding, provider-specific callback authentication, sandbox tests and settlement files were not supplied. Live payment initiation fails closed.
- Payment callback-to-ledger posting, payment settlement reconciliation import, automated recurring invoice generation, dunning scheduler, credit-note issuance API, KRA eTIMS adapter, promotion redemption/approval APIs, full plan entitlement editor, role grant/revocation UI and support read-only access workflow remain incomplete. The module-level entitlement provider is wired, but individual resource APIs must continue to enforce their own membership, role, consent, legal-authority and resource-specific policies.
- Subscription upgrades/downgrades are blocked when an active subscription exists until proration, customer authorization and effective-date rules are implemented and tested.
- The canonical PostgreSQL migration was not executed against a disposable PostgreSQL instance in this environment. Database RLS policies are enabled and intentionally closed for client access; the server must use a reviewed privileged connection and enforce the application authorization checks.
- No production customer records, organization UUIDs, provider credentials, tax decisions or price catalogue were available. No production prices or plan feature limits are invented. The initial Super Admin must configure tax rules through a reviewed database operation before paid invoice issuance can proceed.
- Kenyan VAT/eTIMS treatment needs qualified tax review; no tax rate or KRA integration is asserted.

## Operational safety

A pending or sandbox payment is not money received. A paid subscription is not a legal authority. Feature entitlements are only one input to authorization; identity, active account, membership, role permission, consent, legal authority, feature availability and resource-level policy remain independently required.
