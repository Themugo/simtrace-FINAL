# Business Commercial Integration Audit & Implementation — 2026-11-29

## Source findings
- Commercial organization, subscription, plan, entitlement and invoice data are in PostgreSQL, accessed through `backend/src/db/postgres.ts` and the active `backend/src/routes/commercial.routes.ts`.
- Business identity and inspection data are in MongoDB through `InstitutionalPartner`, `InstitutionalMember`, and `BusinessInspection`.
- Existing PostgreSQL `license_entitlements` and `commercial_plan_entitlements` are reused. No second billing engine was introduced.
- The prior `BUSINESS_INSPECTION_DAILY_LIMIT` remains informational/legacy; verification now requires a verified Mongo-to-Postgres mapping and subscription feature entitlement.

## Implemented
- `BusinessOrganizationMapping` binds one Mongo institutional partner to one existing active PostgreSQL business organization using unique identifiers on both sides.
- Super Admin-only mapping creation validates that the institutional organization is active, verified, and has a registration number; validates that the PostgreSQL organization exists and is active; and records actor, timestamp, reason and history.
- Mapping suspension/revocation is audited.
- `businessEntitlements.service.ts` reads the existing subscription, plan and feature entitlements; rejects missing mappings, inactive subscriptions and disabled features.
- Usage is written to PostgreSQL `business_inspection_usage_ledger` with unique organization/idempotency key and transaction-scoped advisory lock.
- Internal verification consumes `business.device_verification`; PDF report generation consumes `business.report_generation`.

## Commercial configuration required
Existing plans must be explicitly configured with `business.device_verification` and `business.report_generation` in `commercial_plan_entitlements` or `license_entitlements`. No prices or allowance amounts were invented. A missing feature fails closed.

## Limits
- The integration is implemented against the inspected schema, but cannot be certified without applying the SQL migration and testing against real disposable PostgreSQL and MongoDB instances.
- A subscription plan may expose unlimited usage with a null quantity; finite quantity enforcement is transactionally checked.
- This does not replace the existing commercial payment and invoice lifecycle.
