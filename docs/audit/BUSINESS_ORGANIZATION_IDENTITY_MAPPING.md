# Business Organization Identity Mapping

A new Mongo `BusinessOrganizationMapping` stores a unique pair: `InstitutionalPartner._id` and PostgreSQL `organizations.id` (UUID). It is not inferred from matching names or email addresses.

Only a Super Admin can create, suspend or revoke a mapping through the business API. Creation requires a currently verified/active institutional partner, a registration number, and an existing active PostgreSQL organization of type `enterprise` or `business`. Mapping history and audit events are persisted.

A mapping in any state other than `active` and `verified` cannot authorize commercial entitlement checks.

Migration prerequisite: apply `supabase/migrations/20261129010000_business_commercial_completion.sql`, then run the Mongo index migration `cd backend && npm run migrate:business-inspection`.

Reconciliation still requires a production governance runbook and real tenant data review; no automatic name/email matching is performed.
