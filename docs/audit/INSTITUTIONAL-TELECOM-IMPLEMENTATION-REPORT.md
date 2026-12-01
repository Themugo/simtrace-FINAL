# SIMTRACE Institutional & Telecom Integrations — Implementation Report

**Foundation:** SIMTRACE Phase 6–7 implementation ZIP (SHA-256 `0a353f71ca6faa49376ca0a532b1bfafbd56711fab92d4fd1ed9dfc53d1659e1`)  
**Implementation source:** SIMTRACE full updated project ZIP (SHA-256 `4ed86839685e3228913f0542da9b72e0822aa01995ade489521315443958f49c`)  
**Date:** 28 November 2026

## Audit summary

The supplied project already contained a substantial institutional implementation. The correct approach was to audit and harden it, not add duplicate organization, consent, notification, audit or telecom systems.

### Reused infrastructure

- Existing authentication and persisted-account middleware.
- Existing admin and super-admin role authorization.
- Existing Mongo/Mongoose application models and index migration conventions.
- Existing private device-evidence storage and malware-scanning services, reused for institutional evidence.
- Existing notification outbox/service and notification worker, extended with institutional expiry processing.
- Existing audit-log model, supplemented by institutional domain audit events.
- Existing API client, SPA route registration and SIMTRACE page structure.
- Existing Phase 6–7 family consent remains a separate authorization domain; institutional permissions do not grant family access.

### Institutional capabilities found and retained

- Partner registration and identity verification review.
- Institutional memberships, staff invitation/acceptance and role assignment.
- Private evidence upload, integrity checks, malware scanning and time-limited download.
- Agreement versioning, review transitions, two-party execution evidence, activation and expiry.
- Agreement-backed scope grants and response field allowlists.
- Subject-bound authorizations, verified legal authority records and revocation.
- Draft/submission/supplement/cancellation of institutional access requests.
- Maker-checker review, execution-time reauthorization and minimal disclosure.
- Emergency-specific authority, time limits and independent post-event review.
- Data-subject privacy request tracking and security-incident response records.
- Provider onboarding catalogue, fail-closed adapter contract and production approval gate.
- Institutional and admin governance frontend pages connected to the institutional API.

## Hardening changes in this pass

1. Corrected institutional staff permission catalogue to include explicit `legal_authority.submit`, `evidence.manage` and `integration.manage` permissions.
2. Reworked institutional role checking so compliance/evidence permissions are enforced at the specific endpoint that needs them rather than imposing an unrelated legal-authority permission on every compliance-officer action.
3. Enforced evidence-management permission on institutional evidence downloads.
4. Bound guardian-authorization evidence to the exact independently verified guardian-authority evidence record.
5. Added future issue-date rejection when legal authority is used to validate an access request.
6. Added separation between agreement approval and subsequent execution/activation.
7. Added a controlled institution reactivation path that may restore only previously suspended, still-valid grants backed by active agreements and clean evidence; revoked grants remain revoked.
8. Corrected the static audit to test the actual private institutional evidence reference scheme used by the implementation.
9. Adjusted institutional governance page grids to collapse responsively on narrow screens.
10. Replaced duplicate/mock `/partners` and legacy `/telecom-portal` frontend workflows with compatibility aliases to the canonical institutional portal.
11. Updated active API and database model registries to include the current institutional and family-safety modules and documented legacy model separation.
12. Corrected the live-map and toast clients to use the authenticated `join_device_room` and `realtime_event` Socket.IO protocol rather than stale legacy event names.
13. Retired the unbacked telecom dashboard in favour of the canonical institutional portal and replaced fictitious public API v1/subscriber-tracking examples with explicit capability/authorization boundaries.
14. Added provider research findings and explicit Kenya-specific integration limitations.

## Provider readiness

| Provider | Publicly verified evidence | SIMTRACE state | Production status |
|---|---|---|---|
| Safaricom Kenya | Daraja 3.0 developer platform; publicly visible payment/M-PESA API purpose | Catalogue only; product/legal engagement required for any telecom data capability | Blocked |
| Airtel Kenya | Airtel Africa country-aware developer portal includes Kenya; product and go-live onboarding | Catalogue only; Kenya product entitlement and partner approval unverified | Blocked |
| Telkom Kenya | No authoritative Kenya API capability verified; public Telkom API portal reviewed is Telkom SA SOC Limited | Catalogue only; direct Kenya engagement required | Blocked |

No provider-specific SIMTRACE adapter, production credential, signed provider webhook verifier or live subscriber-data connection is claimed.

## Verification performed

- Institutional static architecture/security audit: **31 checks passed, 0 failed**.
- General runtime contract audit: **4/4 passed**.
- Frontend application static audit: **127 API paths, 15 route files, 34 required contracts; 0 failures**.
- Import integrity audit: **317 files scanned; 0 missing imports**.
- Existing focused Vitest integration suite (including a new unsupported-scope regression and agreement maker-checker assertions): **not run** — backend dependencies are incomplete; `vitest` executable is absent. An online `npm ci` attempt timed out and offline install failed because `zod@3.25.76` is not cached.
- Backend TypeScript type-check: **blocked** — `@types/node` is missing from the installed dependency tree (`TS2688`). The project declares Node 20.x; the available runtime was Node 22.16.0.
- Offline backend dependency installation: **blocked** — npm cache does not contain the required `zod@3.25.76` package; `npm ci --offline` returned `ENOTCACHED`.
- Database migration: source reviewed; **not executed** because no disposable MongoDB instance/connection was available.
- Browser/E2E journeys: **not run** — frontend dependencies and browser runtime are not available in this environment.
- External provider sandbox tests: **not run** — no provider account, product approvals or sandbox credentials were supplied.

## Release classification

| Classification | Result |
|---|---|
| Source implementation | Present and hardened |
| Static architecture audit | Passed (24/24) |
| Backend build/type-check | Not verified; dependency blocker |
| Automated integration tests | Not executed |
| Database migration | Not executed |
| Browser/E2E | Not executed |
| Provider sandbox integration | Not configured or tested |
| Legal verification | Not performed; counsel review required |
| Production approval | Not approved; all telecom production paths remain fail-closed |

## Remaining release gates

1. Restore dependencies using a working package registry and a supported Node runtime.
2. Run backend/frontend type checks and complete test suites.
3. Run the migration against a disposable MongoDB replica set and verify indexes.
4. Execute all institutional integration tests and browser journeys at 320/360/390/430px, tablet and desktop.
5. Complete a separate security review of institutional evidence storage, role permissions, privacy request handling and audit retention.
6. Obtain legal review of Kenyan lawful bases, controller/processor roles, children, emergency access, telecom data access and retention.
7. Obtain actual provider product documentation, sandbox access, signed callback requirements, agreements and written production approval before registering a provider adapter.

**Conclusion:** This phase's institutional workflow foundation is present and the static audit passes after hardening. It is not runtime-certified, legally verified or production-approved. The absence of provider credentials and sandbox approvals is an explicit integration boundary, not a simulated success.
