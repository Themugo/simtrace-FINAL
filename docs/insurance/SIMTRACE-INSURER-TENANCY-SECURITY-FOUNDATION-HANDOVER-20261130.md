# SIMTRACE — Insurer Tenancy & Security Foundation Handover

**Checkpoint:** 2026-11-30  
**Base:** `SIMTRACE-INSURANCE-PORTAL-IMPLEMENTATION-20261130.zip`  
**Milestone:** Backend Insurer Tenancy & Security Foundation  
**Release state:** Controlled preview; operational claims and settlement processing remain disabled.

## 1. Foundation preservation

The November 30 insurance portal implementation is retained. The existing web portal, mobile companion, telecom workspace, navigation, branding and previous handover remain in place. This milestone adds backend foundation work and closes legacy mutation paths that could otherwise bypass the new release gate.

The working directory was extracted from the approved insurance implementation archive. The archive SHA-256 verified as:

`e1315e30f5d9cf071139466c1336e8afb6e1ecf6f1c16260a3efe9c7e8b807a0`

The extracted workspace does not contain Git metadata. No branch or commit history could therefore be verified or created in this environment.

## 2. Implemented

### 2.1 Insurer tenancy

Added migration:

`supabase/migrations/20261130010000_insurer_tenancy_security_foundation.sql`

Added:
- A Mongo-authenticated identity bridge to canonical PostgreSQL `users` using `external_identity_id`; only verified email/phone values may bind an existing PostgreSQL identity.
- `insurer_organizations`, linked one-to-one to an existing `organizations` row whose type is `insurance`.
- `insurer_memberships`, with user, insurer, role, capability snapshot, status, invitation expiry, activation and revocation timestamps.
- Seed mapping for existing insurance-type platform organizations.
- Initial `insurer_admin` membership only for the existing platform organization owner.
- Row-level security policies scoped to the platform organization claim.
- Tenant indexes and uniqueness constraints.

No insurer organizations or partner agreements are invented. Existing insurance organizations are mapped by migration; an organization that does not already exist is not silently created.

### 2.2 Roles and capabilities

Added eight roles:
- `insurer_admin`
- `operations_manager`
- `claims_assessor`
- `senior_claims_approver`
- `policy_verification_officer`
- `fraud_risk_analyst`
- `compliance_officer`
- `read_only_auditor`

Capabilities are checked against a hard role ceiling. Membership capabilities are intersected with the canonical role capability set at request time. Users cannot assign themselves roles. Additional insurer administrators require a separate governed bootstrap process and cannot be granted through the ordinary invitation endpoint.

Invitations are addressed to an existing SIMTRACE account's verified email, expire after seven days, and cannot overwrite an active membership. The invited account can view its pending invitation inbox and accept only its own invitation; administrators may suspend or revoke memberships but cannot activate an invitation on another user's behalf. Invitation targets are resolved from the authoritative Mongo account store and must have a verified email before a PostgreSQL identity is provisioned. Additional insurer administrators cannot be assigned through this route. Membership status transitions are constrained; a revoked or suspended membership cannot simply be reactivated through an arbitrary status update.

### 2.3 Backend API

Added and mounted `backend/src/routes/insurance-foundation.routes.ts` under `/api/insurance`.

Endpoints:
- `GET /api/insurance/organizations` (authenticated user's insurer memberships)
- `GET /api/insurance/invitations` (authenticated user's pending invitations)
- `GET /api/insurance/foundation/status`
- `GET /api/insurance/members`
- `POST /api/insurance/members/invitations`
- `POST /api/insurance/members/accept-invitation`
- `PATCH /api/insurance/members/:id/status`
- `GET /api/insurance/policies/verification-requests`
- `POST /api/insurance/policies/verification-requests`
- `GET /api/insurance/integrations`
- `POST /api/insurance/integrations/prospective`
- `GET /api/insurance/audit` and `GET /api/insurance/audit/verify`

All tenant-specific endpoints require authentication and a persisted insurer membership. A selected insurer ID is supplied as `x-insurer-organization-id` (or `insurerOrganizationId` query parameter) only as a tenant selector; the backend resolves the Mongo-backed authenticated identity to a canonical PostgreSQL user and verifies the selected insurer membership before granting access. The selector alone grants no authority. Missing database configuration, an unapplied migration or an unavailable database returns a controlled 503.

### 2.4 Maker-checker foundation

Added `insurer_claim_review_controls` with:
- Assessor identity.
- Independent checker identity.
- Recommendation and review state.
- A database constraint that assessor and checker cannot be the same user.

Added a service-level separation assertion. No operational claim decision endpoint is enabled by this milestone.

### 2.5 Policy verification

Added `insurer_policy_verifications` and pending-only registration.

A request:
- Is tenant-scoped.
- Requires `insurance.policy.verify`.
- Stores an external policy reference.
- Validates coverage dates and device reference length.
- Creates only `pending_verification`.
- Cannot overwrite a record that has already become verified.
- Does not itself prove coverage or create a claim.

Verified status requires a verified actor and timestamp at the database level. No public API in this milestone can mark a policy verified; that must come from a separately authorized insurer verification process or future certified adapter.

### 2.6 Evidence architecture

Added `insurer_evidence_objects` and `privateEvidenceStorage.ts`.

The adapter is deliberately disabled until a private object-storage provider, malware scanning and authenticated retrieval are configured. It does not generate public URLs or upload links. Metadata validation limits supported MIME types and file size to 20 MiB.

The evidence API currently returns `PRIVATE_EVIDENCE_STORAGE_NOT_CONFIGURED` (503).

### 2.7 Audit and integration governance

Added `insurer_audit_events` with:
- Tenant, actor, action, resource and outcome.
- Request correlation and network context.
- Metadata.
- Previous and current SHA-256 event hashes.
- Append-only restrictions for ordinary authenticated roles.

Sensitive membership and verification authorization denials are also appended to the audit chain.

Added `insurer_integration_registry` with onboarding states from `not_onboarded` through partner approval, credentials, sandbox, certification and controlled activation. Prospective registration always starts at `not_onboarded`. The API does not activate providers and does not store raw credentials.

### 2.8 Legacy release-gate closure

Legacy insurance mutation paths were independently guarded at both route and service levels:
- Policy issuance and status mutation.
- Policy renewal and expiry mutation.
- Claim submission and decision.
- Claim evidence mutation.
- Device-recovered claim mutation.
- Settlement.

Legacy policy and claim reads remain owner-scoped. Synthetic payment references remain prohibited.

The canonical generic insurance workflow route remains fail-closed.

## 3. Verification executed

| Verification | Result |
|---|---:|
| Insurance portal static audit | 27/27 passed |
| Telecom portal regression audit | 23/23 passed |
| Institutional static audit | 31/31 passed |
| Platform workspace route audit | 5/5 passed |
| Phase 4 release gate architecture | 23/23 passed |
| Phase 4 TypeScript syntax checks | 10/10 passed |
| New insurer tenancy/security audit | 52/52 passed |
| TypeScript syntax transpilation of seven changed TS files | 6/6 passed, zero syntax diagnostics |

The new static audit is `scripts/e2e/insurance-tenancy-security-audit.mjs`, invoked with:

`npm run validate:insurance-security`

## 4. Not certified / environment blockers

The following have **not** been run or certified:
- Full frontend or backend TypeScript typecheck.
- Unit and integration test suites.
- PostgreSQL migration application.
- PostgreSQL RLS runtime tests.
- Cross-tenant API tests against a live database.
- Invitation and membership lifecycle integration tests.
- Browser tests.
- Mobile build/tests.
- Production builds.
- Private object-storage integration.
- Malware scanner integration.
- Insurer sandbox tests.
- Signed insurer webhook verification.
- Settlement or reconciliation tests.

The environment has no installed project `node_modules`. The new identity bridge and invitation inbox are implemented in source, but require runtime verification against real verified SIMTRACE accounts. The authenticated Mongo identity is bound to a canonical PostgreSQL user using verified email/phone matching; insurer selection is checked against persisted membership, not trusted as authority. `npm ci --ignore-scripts --no-audit --no-fund` was attempted but interrupted by the execution time limit before dependencies were installed. The backend typecheck is blocked by missing `@types/node`; frontend typecheck is blocked by missing React, Vitest, Node and other project dependencies. No PostgreSQL client or Docker runtime was available to apply and test the migration.

The extracted workspace has no `.git` directory. No commit was created.

## 5. Release gates

| Gate | State | Reason |
|---|---|---|
| A — Architecture and baseline audit | Static review complete; runtime baseline pending | Dependencies and DB runtime unavailable |
| B — Insurer tenancy | Implemented; migration not applied | Requires PostgreSQL rehearsal |
| C — Identity and capability security | Implemented; runtime tests pending | Requires authenticated DB/API integration tests |
| D — Maker-checker and audit | Schema/service foundation implemented; certification pending | Requires transactional DB tests and independent review |
| E — Policy verification and private evidence | Policy pending workflow implemented; evidence storage disabled | Requires trusted verification source and private storage/scanner |
| F — Insurer integration and operational activation | **BLOCKED** | No partner approval, credentials, sandbox evidence or certification |
| G — Independent security and release certification | **PENDING** | Requires all prior runtime and security tests |

## 6. Required next actions

1. Install dependencies in a complete development environment and run full typechecks, tests and production builds.
2. Apply the migration to a disposable PostgreSQL instance; inspect the schema, constraints and RLS policies.
3. Create two isolated insurer test tenants and execute cross-tenant API and direct database access tests.
4. Test invitation expiry, activation, suspension, revocation and capability ceilings.
5. Test audit hash-chain continuity and append-only permissions.
6. Obtain and configure a private storage provider and malware scanner before enabling evidence operations.
7. Implement independently authorized policy verification before any policy is treated as insurer-confirmed.
8. Complete a separate partner onboarding and certification process before any live insurer adapter or claims processing is considered.

**Final state:** Backend insurer tenancy and security foundation has been implemented in source and passes static/syntax checks. It is not yet database-runtime certified. Claims processing, policy lifecycle mutations, evidence uploads, settlement and provider activation remain disabled.
