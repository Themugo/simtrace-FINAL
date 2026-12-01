# Phase 3 — Institutional Identity and Tenancy

The existing InstitutionalPartner and InstitutionalMember models remain canonical. Existing routes already implement organization registration, staff invitations to existing SIMTRACE accounts, seven-day invitation expiry, acceptance, role/permission assignment and membership status changes. Phase 3 adds `resolveInstitutionalTenant`, which requires a verified active organization and an active persisted membership, and checks explicit permissions before returning a tenant context.

A separate federation invitation metadata model supports hashed token storage, recipient binding, expiry and single-use state. It is not yet wired into the existing notification and acceptance routes. The current institutional invite flow identifies the intended user by account ID and sends a notification; do not represent this as a fully tokenized email invitation.

**Not certified:** end-to-end cross-tenant API tests, organization switching race tests, role matrices for telecom versus insurance, and revoked-membership cache invalidation. The existing institutional routes must be tested and extended before Gate A can pass.
