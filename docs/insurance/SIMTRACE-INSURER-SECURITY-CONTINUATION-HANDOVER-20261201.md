# SIMTRACE — Insurer Security Continuation Handover

**Date:** 2026-12-01  
**Foundation:** `SIMTRACE-INSURER-TENANCY-SECURITY-FOUNDATION-20261130.zip`  
**Milestone:** Identity, invitation, audit-integrity and portal integration hardening  
**Release state:** Preview / onboarding status only. Operational claims and settlement processing remain disabled.

## 1. Changes completed

### 1.1 Authoritative invitation identity resolution

The previous invitation flow depended on a PostgreSQL shadow-user row already existing for the invitee. That created an onboarding dead end: a new invitee could not be invited until their shadow identity had already been synchronized.

The flow now:
- Resolves the invitee from the authoritative Mongo-backed SIMTRACE `User` model.
- Requires the invitee's persisted `emailVerified === true` state.
- Derives the external identity ID, email, phone and display name from the persisted account, not the request body.
- Binds or creates the corresponding canonical PostgreSQL user through the identity synchronization service.
- Rejects conflicting external identity/contact bindings.
- Creates the insurer invitation only for an active canonical PostgreSQL user.
- Retains the seven-day invitation expiry and invitee-only acceptance rule.

The API still does not accept a client-supplied user ID as proof of identity.

### 1.2 Identity error handling

Known identity failures now return their intended controlled 4xx responses:
- Unverified contact.
- Disabled account.
- Invalid external identity.
- Conflicting identity binding.

Unexpected database, migration and service failures remain fail-closed as 503 responses.

### 1.3 Audit-chain integrity

Audit hashing now uses canonical JSON serialization with stable object-key ordering. The hash includes the event's tenant, actor, action, resource, outcome, request correlation ID, client IP, timestamp and metadata.

Added:
- `GET /api/insurance/audit/verify`
- Server-side per-tenant hash-chain verification using bounded 1,000-row keyset pages.
- Database triggers that reject audit-row update, delete and truncate, including when mutations are attempted by the backend's ordinary database role.
- Request correlation and client IP in authorization-denial audit events.

The migration stores the IP value as text so the exact value used in the hash can be reconstructed without database `inet` formatting differences.

### 1.4 Membership governance

Membership status changes now serialize on the insurer organization row and protect the final active `insurer_admin` from suspension or revocation.

Role validation uses own-property checks rather than JavaScript's prototype-inclusive `in` operator.

The invitation and role capability seed was compared with the canonical `insurer_admin` capability map: 16 of 16 entries match.

### 1.5 Portal-to-API integration

The web portal now:
- Loads insurer organizations through the authenticated `/api/insurance/organizations` endpoint.
- Provides an organization selector when the account has multiple active insurer memberships.
- Loads the selected organization's persisted foundation status.
- Shows organization verification/operational state and the release gate.
- Retains the explicit no-partner-approval statement and Gate F blocked notice.

The portal does not display fabricated policy or claims counts, and does not activate claims, evidence or settlement operations.

Added API client methods for insurer organization listing, invitations, foundation status, members, membership invitations/status, integrations, audit listing and audit verification.

### 1.6 Static audit additions

The insurance security audit now checks:
- Canonical administrator role/capability parity.
- Mongo-backed invitation target resolution.
- Audit canonicalization and IP inclusion.
- Audit-chain verification endpoint.
- Database-enforced audit immutability.
- Last-administrator protection.
- Request correlation for denied authorization attempts.

The insurance portal audit now checks authenticated organization loading and persisted security-status display.

## 2. Verification

| Check | Result |
|---|---:|
| Insurer tenancy/security static audit | 56/56 passed |
| Insurance portal static audit | 30/30 passed |
| Telecom regression audit | 23/23 passed |
| Institutional static audit | 31/31 passed |
| Platform workspace route audit | 5/5 passed |
| Phase 4 architecture audit | 23/23 passed |
| Phase 4 syntax audit | 10/10 passed |
| Changed TypeScript/TSX syntax transpilation | 9/9 files, zero syntax diagnostics |
| Security audit script syntax | Passed |

## 3. Verification not completed

This environment still does not contain project `node_modules`. An `npm ci --ignore-scripts --no-audit --no-fund` attempt was interrupted by the execution environment's time limit before dependency installation completed.

Consequently, these are still not certified:
- Full backend or frontend TypeScript typecheck.
- Unit and integration test suites.
- Production web or backend build.
- PostgreSQL migration application and rollback rehearsal.
- PostgreSQL RLS runtime tests.
- Two-insurer cross-tenant API and direct-database negative tests.
- Identity synchronization and invitation lifecycle tests against MongoDB and PostgreSQL.
- Audit-chain tamper tests against PostgreSQL.
- Browser/mobile end-to-end journeys.
- Private object-storage and malware-scanner integration.

No PostgreSQL client/server or Docker runtime was available in the execution environment. Static SQL review is not a substitute for applying and exercising the migration.

## 4. Remaining release gates

| Gate | State |
|---|---|
| A — Architecture/static baseline | Static checks pass; runtime baseline pending |
| B — Insurer tenancy | Source implemented; migration/runtime isolation tests pending |
| C — Identity and membership security | Source hardened; Mongo/PostgreSQL lifecycle tests pending |
| D — Audit and maker-checker | Source/schema hardened; transactional/tamper tests pending |
| E — Policy verification and private evidence | Pending-only policy flow; evidence adapter remains disabled |
| F — Partner integration and operational activation | **BLOCKED** — no partner approval, credentials, sandbox evidence or certification |
| G — Independent security/release certification | **PENDING** |

## 5. Non-negotiable restrictions

- No live insurer integration claims.
- No operational claims intake, approval, rejection or recovery mutation.
- No settlement or payment execution.
- No synthetic payment references.
- No policy treated as insurer-confirmed without authoritative verification.
- No public evidence URLs or unscanned evidence access.
- No activation based only on a provider registry row.
- No Gate F or Gate G approval based solely on static source checks.

**Checkpoint decision:** Continue with database-backed migration rehearsal, RLS verification and multi-tenant identity/invitation tests. Do not activate operational claims processing.
