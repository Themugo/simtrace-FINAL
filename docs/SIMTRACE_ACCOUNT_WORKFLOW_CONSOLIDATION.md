# SIMTRACE Account and Workflow Consolidation Register

**Status:** implementation register / not a production certification  
**Baseline:** SIMTRACE-PRODUCTION-CERTIFICATION-20261128.zip  
**Principle:** preserve the existing platform foundation; consolidate identity, authorization and shared services without collapsing distinct operational workflows into one dashboard.

## Canonical account classes

1. **Personal account (primary):** device ownership and registration; device verification; lost-device reporting and recovery; family relationships; guardian/dependant permissions; minor safety and consent-based location; alerts; account security.
2. **Business account:** organization onboarding, staff membership and pre-purchase device inspection.
3. **Phone repairer account:** repair intake, pre-repair device-history check, customer declaration, inspection record and escalation of suspicious devices.
4. **Law-enforcement account:** verified institutional membership, assigned investigations, authorized evidence and recorded case access.
5. **Telecom account:** operator tenancy, staff and regional workspaces, approved scopes and provider-specific integrations; multinational expansion is represented by additional operator entities and jurisdictions.
6. **Insurance account:** authorized policy/claim verification, incident evidence, review and claim decision workflow.
7. **Administration governance layer:** Super Admin creates and manages admin identities and assigns least-privilege responsibilities. Admin accounts are not a public customer account class.

A user may hold multiple authorized memberships under one SIMTRACE identity. A guardian is a relationship/permission granted to a Personal Account, not a separate account class.

## Family relationship policy

- Maximum **2 active guardians per person**.
- Maximum **2 active dependants per guardian**.
- A pending invitation does not consume an active relationship slot.
- A relationship in safeguarding review is not active and grants no guardian permissions.
- Capacity is checked when an invitation is created, when the invitee accepts, and again when a safeguarding reviewer approves activation.
- Revoked, rejected and expired relationships do not count as active.
- Consent expiry and revocation continue to govern access independently of membership display state.

## Existing implementation evidence and consolidation work

| Domain | Existing foundation in baseline | Consolidation target | Current status |
|---|---|---|---|
| Identity/authentication | Shared auth and persisted-account middleware | One identity with verified memberships and authorization context | Audit required across legacy and active implementations |
| Personal devices | Active modular device routes and ownership/evidence services | Canonical device record and owner lifecycle | Preserve; full journey certification outstanding |
| Family safety | Active family-safety routes, memberships, invitations, consent, check-ins, safeguarding review | Personal Portal family workspace with relationship caps and consent lifecycle | 2/2 caps added to active route checks and legacy guardian service; runtime tests blocked by missing dependencies |
| Location | Consent and tracking-session models/services | Purpose-bound access, child safeguards, expiry and revocation | Preserve; legal-authority and child-safety review remains required |
| Lost device/recovery | Active recovery route family and evidence foundations | Owner report → triage → authorized assignment → recovery → closure | End-to-end certification required |
| Business inspection | Organization/workspace foundations | Business pre-purchase inspection and staff controls | Dedicated end-to-end workflow not yet established |
| Repairer | Legacy repair-shop/reseller models and APIs | Repair intake and history-check workflow mounted in active API | Legacy route integration gap; not certified |
| Law enforcement | Institutional and law-enforcement pages/case/evidence foundations | Institution verification and assigned-case access | Consolidation and access-boundary tests required |
| Telecom | Institutional partner, agreements, scope grants and approval gates | Operator tenants, staff, regions and provider adapters | Provider onboarding remains gated by real approvals/credentials |
| Insurance | Insurance pages and legacy role/workflow references | Claims and evidence workflow in active API | Incomplete; not certified |
| Admin governance | Active and legacy RBAC/admin implementations | Super Admin-governed admin lifecycle and least privilege | Conflicting role surfaces require canonicalization |

## Route ownership target

- Public: product information, eligibility, registration entry points, sign-in, trust and support.
- Personal: `/portal/personal/*` (devices, family, safety/location, lost-device, verification, security).
- Business: `/portal/business/*` (organization, staff, inspections, reports).
- Repairer: `/portal/repairer/*` (intake, history checks, inspection records, referrals).
- Law enforcement: `/portal/law-enforcement/*` (assigned cases, evidence, actions).
- Telecom: `/portal/telecom/*` (operator workspaces, staff, integrations, scope approvals).
- Insurance: `/portal/insurance/*` (claims, evidence, review, decisions).
- Admin: `/admin/*`; Super Admin-only governance routes must be separately guarded.

These are target route namespaces, not a claim that all routes have already been created. Existing routes should be migrated behind compatibility redirects only after their callers, permissions and API contracts are mapped.

## Non-negotiable access boundaries

- Never authorize from a client-selected role, route name or organization ID alone.
- Resolve membership, role, permission, purpose, scope and consent on the server for every protected request.
- A guardian does not receive continuous location access merely by accepting a relationship; each data use must be within current permissions and applicable child-safety authority.
- Business and repairer checks return only the minimum device-risk/history result needed for the transaction; they do not expose owner identity, family data or live location.
- Law-enforcement and insurer access is case/policy scoped, justified and audited.
- Telecom access is operator-tenant and approved-scope scoped; provider adapters remain disabled until onboarding and cryptographic callback verification are complete.
- Admin privileges are generated and governed by Super Admin, with audit, separation of duties and revocation.

## Verification still required before production sign-off

1. Install dependencies from lockfiles in the supported Node environment and run frontend/backend typechecks, unit tests and production builds.
2. Run family integration tests on a replica-set MongoDB deployment; test two active guardian/dependant limits, approval-time rechecks, revocation/expiry slot release and concurrent acceptance/approval.
3. Add and run cross-tenant and cross-account authorization tests for all six account classes.
4. Verify every frontend route maps to a mounted API contract; remove or redirect legacy routes only after call-site migration.
5. Complete browser tests for personal, business, repairer, law-enforcement, telecom, insurance, admin and Super Admin journeys.
6. Complete privacy, child-safety, legal-authority, evidence-custody and provider onboarding reviews.

## Current change boundary

This checkpoint implements only the confirmed family relationship cap in the active family-safety API and legacy in-memory guardian service, and updates/adds tests. It does **not** claim that all seven operational/governance workflows have been consolidated or certified. The remaining work is explicitly tracked above to avoid presenting dormant pages or legacy APIs as production functionality.
