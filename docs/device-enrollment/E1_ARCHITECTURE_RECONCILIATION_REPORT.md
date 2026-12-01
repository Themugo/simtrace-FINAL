# E1 — Device Enrollment Architecture Reconciliation Report

**Foundation inspected:** `SIMTRACE-SIX-WORKSPACE-VISUAL-QA-20261201.zip` (extracted root `SIMTRACE-INSURER-SECURITY-CONTINUATION/`), imported as Git baseline commit `65019cd`.
**Method:** source inspection of the live code paths (not documentation), runtime import probe of `backend/src/app.ts`, baseline typecheck and baseline test runs.
**Date:** 2026-12-01

---

## 0. Which code is live

| Area | Live implementation | Not live / legacy |
|---|---|---|
| Backend entry | `backend/server.ts` → `backend/src/server.ts` → `backend/src/app.ts` → `backend/src/routes/index.ts` | `backend/routes/*.ts` (77 files) are only reachable where `src/routes` explicitly re-mounts them (`auth.js`, `oauth.js`, `verification.js`) |
| Device registry | Mongoose `Device` model, collection `devices` (`backend/src/models/device.model.ts`), routes `backend/src/routes/device.routes.ts` mounted at `/api/devices` | Postgres `devices` table in `backend/src/repositories/domains/device.repository.ts` (org-scoped commercial/workflow use only); legacy `backend/models/Device.ts` |
| Users | `User` in `backend/db/index.ts` (used by `auth.middleware.ts`) | Duplicate `backend/models/User.ts` (see defect D1) |
| Organisations | `InstitutionalPartner` + `InstitutionalMember` (`backend/src/models/institutional.model.ts`) carry an explicit `verificationStatus` workflow; `Organization`/`OrganizationMember` in `backend/db/index.ts` (no verification state) are used for delegated device managers | — |
| Web | Vite SPA, `src/App.tsx` path router → `app/**/page.tsx` | Next.js artefacts (`next.config.ts`) are not the build path |
| Mobile | Expo SDK 50 managed app (`mobile/`) | — |

## 1. Existing implementation and status

| # | Capability | Files | Status found |
|---|---|---|---|
| 1 | Canonical device record | `src/models/device.model.ts` | **Implemented.** Owner, status, ownership verification, delegated managers, ownership history. Raw IMEI kept in `imei` (legacy field, never serialised) plus HMAC `imeiHash`. |
| 2 | Ownership verification workflow | `src/routes/device.routes.ts` (`/verification`, `/claims`, `/disputes`, `/transfers`) | **Implemented** (manual review, evidence custody, transfers, disputes, security hold). |
| 3 | Registration | `POST /api/devices` | **Implemented**; status `pending_verification`; anti-enumeration 409. No installation/app identity. |
| 4 | Identity history | `src/services/deviceHistory.service.ts` | **Implemented** projection across reports, inspections, repairs, identifier observations, disputes, evidence. |
| 5 | IMEI normalisation / Luhn / HMAC / masking | `src/services/deviceIdentifier.service.ts` | **Implemented.** Domain-separated HMAC; 15-digit Luhn; 16–17 digit values accepted without Luhn (IMEISV/MEID compatibility). |
| 6 | Identifier provenance | `src/models/deviceIdentifierObservation.model.ts` | **Implemented for repairer/business flows** (`captureMethod`, `validation`, `verificationStatus`, conflicts). Not used by consumer registration. No `os_api` / MDM / organisation-import provenance values. |
| 7 | Scanner / camera | `mobile/src/services/deviceScanner.ts`, onboarding screens | **Honest metadata-only scanner** (does not claim IMEI access). No barcode capture wired to registration. |
| 8 | Device detection / observations | `src/services/deviceDetection.service.ts`, `deviceDetectionObservation.model.ts`, federation models | **Implemented** (separate concern; not an identity proof). |
| 9 | Authentication | `src/middleware/auth.middleware.ts` | **Implemented:** JWT + persisted `UserSession` hash + live account/tokenVersion check. |
| 10 | Google sign-in | `backend/routes/oauth.ts` | **Partial.** Server-side code exchange; HMAC state **not bound to the browser**; links Google to an existing local account **without requiring `email_verified`**; token returned in a URL query string; `"dev"` HMAC fallback; no ID-token issuer/audience/nonce validation. |
| 11 | Apple sign-in | — | **Not implemented.** |
| 12 | Location consent | `src/models/location.model.ts` (`LocationConsent`) | **Implemented** for location sharing. No general capability/permission registry. |
| 13 | Security events | `SystemEvent`, `IntelligenceAlert`, `Anomaly`, `RiskAssessment` models | **Generic.** No device-identity risk events with evidence provenance, confidence and resolution state. |
| 14 | Audit logging | `src/models/auditLog.model.ts`, `backend/db/index.ts` `AuditLog`, `src/security/audit-integrity.ts` (`computeAuditHash`) | **Conflicting** (defect D2). Hash-chain helper exists but is not used for device events. |
| 15 | Enterprise / organisation | `InstitutionalPartner/Member` (verified orgs, roles), `Device.authorizedManagers` (org delegation) | **Partial.** No managed-device assignment, management evidence, compliance policy or decommissioning. |
| 16 | Telecom / insurer portals | `src/routes/insurance-foundation.routes.ts`, telecom services | **Implemented as tenancy foundations;** no live telecom IMEI lookup. |
| 17 | Mobile app | `mobile/src` | Screens for onboarding, devices, security. `deviceKeyStorage.ts` stores an opaque "device key" encrypted with a **hard-coded AES key** (no security value). No platform keys, no attestation. |
| 18 | Web app | `app/devices`, `app/personal`, `app/organization`, `app/admin/devices` | Device list/detail/registration. No enrollment, integrity or capability status. |
| 19 | Role/permission enforcement | `authorizeRoles`, `requirePersistedAccount`, `assertDevicePermission`, `requireOrganization` | **Implemented**; persisted role is authoritative. |
| 20 | Rate limiting | `globalRateLimiter` (all `/api`), `authRateLimiter` | **Implemented** (global); no per-route limiter for enrollment. |
| 21 | Migrations | `backend/scripts/migrate-*.ts` (idempotent index/backfill scripts) | Pattern: script per milestone. |
| 22 | Tests | `backend/__tests__`, `backend/src/__tests__`, `__tests__` (web), `mobile/src/__tests__`, `scripts/e2e/*-audit.mjs` validators | See §8 baseline. |

## 2. Existing API contracts reused

- `POST /api/devices` (canonical registration) — logic extracted into `src/services/deviceRegistration.service.ts` and reused by enrollment so there is exactly one canonical device creation path.
- `GET /api/devices/:id/history` — unchanged.
- `authenticate` + `requirePersistedAccount` — reused on every new route.
- `hashDeviceIdentifier` / `hashTypedDeviceIdentifier` / `maskDeviceIdentifier` — reused unchanged.
- `DeviceIdentifierObservation` — reused for consumer and enterprise identifier provenance (enum extended, no new collection).
- `InstitutionalPartner` / `InstitutionalMember` — reused as the verified-organisation and administrator authority for enterprise enrollment.
- `computeAuditHash` — reused for the enrollment event hash chain.

## 3. Missing functionality (gap register)

| Gap | Spec § | Resolution milestone |
|---|---|---|
| Installation identity (server-issued ID, platform key, PoP registration, lifecycle) | 3B, 8 | E2 |
| Challenge-response, request signing, nonce/timestamp replay protection | 8 | E2 |
| Key rotation, revocation, compromised-installation handling | 8 | E2 |
| Enrollment levels L0–L4 computed server-side | 4 | E3 |
| Consumer enrollment orchestration + status API | 5 | E3 |
| Identifier provenance on consumer path; manual ≠ authoritative | 3C, 5.4 | E3 |
| Capability / permission registry and history | 9 | E3 |
| Play Integrity server verification | 7 | E4 |
| App Attest attestation + assertion verification | 7 | E4 |
| Native key/attestation modules (Android Keystore, Secure Enclave/App Attest) | 5.2, 7 | E4 (client) |
| Enterprise assignment, management evidence, compliance policy, decommission | 6 | E5 |
| Device risk engine with evidence, confidence and enforcement | 10 | E6 |
| Device security dashboard, enterprise dashboard, super-admin oversight | 13, 14 | E6 |
| Apple sign-in; hardened Google linking | 5.1 | E3 (auth hardening) |

## 4. Conflicting or duplicated functionality

| ID | Conflict | Resolution |
|---|---|---|
| C1 | Two device registries (Mongo `devices` live; Postgres `devices` for org workflow) | Enrollment binds only to the live Mongo canonical `Device`. Postgres table untouched. Documented, not merged (out of scope; merging is a data migration). |
| C2 | Two organisation models (`Organization` vs `InstitutionalPartner`) | Enterprise enrollment requires `InstitutionalPartner.verificationStatus = verified` and `status = active` because only that model has a verification workflow. `Organization` remains for existing delegated-manager grants. |
| C3 | `Device.fingerprint` (MAC/bluetooth MAC) and `deviceKey` fields imply hardware fingerprinting | Left in place for compatibility; **not** used as identity evidence by enrollment. |
| C4 | `mobile/src/services/deviceKeyStorage.ts` hard-coded AES key | Superseded by the platform-key installation identity; file left for compatibility, documented as non-security storage. |

## 5. Security defects found in the live code (pre-existing)

| ID | Severity | Defect | Evidence | Action |
|---|---|---|---|---|
| **D1** | **Critical (availability)** | `backend/src/services/insurance/insurerTenancy.service.ts` imports `backend/models/User.ts`, which calls `mongoose.model('User')` a second time. Importing `src/app.ts` throws `OverwriteModelError: Cannot overwrite 'User' model` — **the API cannot boot.** | Runtime import probe | **Fixed** (import the canonical `db/index.js` `User`). |
| **D2** | **High** | Two `AuditLog` schemas share one model name. At runtime `db/index.ts` registers first (requires `method`, `path`, `success`, ObjectId `userId`), so every `AuditLog.create(...)` in `device.routes.ts` fails validation and the route returns **503 `DEVICE_AUDIT_UNAVAILABLE`** — device registration and all audited device operations fail. In tests the load order reverses and the suite crashes with `OverwriteModelError`. | Runtime probe: device-route audit document fails validation on `method,path,success` | **Fixed**: single unified schema in `src/models/auditLog.model.ts`, re-exported by `db/index.ts`; legacy HTTP-audit retention TTL preserved. |
| D3 | High | Google OAuth links to an existing account by email even when Google reports `email_verified=false`. | `routes/oauth.ts` | **Fixed**: linking requires `email_verified=true`; ID token validated (issuer, audience, expiry, nonce). |
| D4 | Medium | OAuth `state` is stateless HMAC not bound to the browser → login CSRF. | `routes/oauth.ts` | **Fixed**: state bound to an HttpOnly, SameSite=Lax cookie + nonce. |
| D5 | Medium | Session token delivered in redirect query string (`?token=`), leaking via history/referrer/logs. | `routes/oauth.ts` | **Fixed**: delivered in URL fragment (`#token=`); web login handler updated. |
| D6 | Medium | `"dev"` fallback HMAC secret in OAuth state. | `routes/oauth.ts` | **Fixed**: refuses to operate without `JWT_SECRET`. |
| D7 | Low | Raw IMEI persisted in `Device.imei` (legacy) alongside the HMAC. | `device.model.ts` | **Not changed** (spec §11: preserve existing HMAC/masking unless reviewed). Recorded in residual risk register; enrollment never stores raw identifiers. |
| D8 | Info | `npm ci` fails on both inherited lockfiles (root: npm arborist crash; backend: lock out of sync with `package.json` — `pg`, `pdfkit` missing). | Install logs | Not changed (no dependency changes in this milestone); recorded as a release blocker. |

## 6. Migration strategy

- **No destructive migration.** New collections only: `device_installations`, `device_enrollment_challenges`, `installation_request_nonces`, `device_enrollments`, `device_enrollment_events`, `device_attestations`, `device_capabilities`, `device_permission_history`, `device_risk_events`, `enterprise_device_assignments`, `enterprise_management_evidence`, `enterprise_enrollment_policies`.
- Existing `deviceidentifierobservations` gains new **enum values** and optional fields (`installationId`, `provenanceAuthority`); existing documents remain valid.
- `auditlogs` schema becomes the union of both historic shapes; both writers stay valid. No data rewrite.
- Index creation script: `backend/scripts/migrate-device-enrollment.ts` (idempotent; `--rollback` drops only the new collections' indexes and never drops data unless `--drop-empty` and the collection is empty).

## 7. Implementation sequence and external dependencies

E2 installation identity → E3 consumer enrollment → E4 attestation → E5 enterprise → E6 risk + dashboards → E7 certification.

| External dependency | Required for | Status at start |
|---|---|---|
| Google Play Console app + Play Integrity API enabled, Google Cloud service account with `playintegrity` access | L2 on Android | Awaiting credentials |
| Apple Developer Team ID + App Attest entitlement + Apple App Attestation Root CA certificate (installed by operator) | L2 on iOS | Awaiting credentials |
| Apple "Sign in with Apple" Service/Bundle ID | Apple account auth | Awaiting credentials |
| Android Enterprise EMM registration / Apple MDM vendor certificate (APNs MDM push cert) or a third-party EMM with signed webhooks | L4 management evidence | Not configured |
| Authorised telecom/GSMA IMEI provider | Authoritative IMEI verification | Not configured |
| MongoDB server binary for integration tests | Persistence integration tests | Unavailable in this build environment (download blocked) |
| Android SDK / Xcode toolchains, physical devices | Native module compilation, real-device certification | Unavailable in this build environment |

## 8. Baseline quality state (before any change)

| Check | Result |
|---|---|
| Frontend `tsc --noEmit` | 184 errors (pre-existing; prior checkpoints recorded syntax-only transpilation, not semantic typecheck) |
| Backend `tsc --noEmit` | 195 errors (pre-existing) |
| Backend vitest | 37 files failed / 30 passed / 2 skipped; 8 failed / 172 passed / 121 skipped tests — failures are dominated by unavailable MongoDB binary and D1/D2 import crashes |
| Frontend vitest (root runner; required adding the missing `@testing-library/dom` peer in the environment) | 84 files failed / 53 passed / 15 skipped; 17 failed / 291 passed / 121 skipped tests |
| Server boot | **Fails** (D1) |

Rule adopted for this milestone: new and changed files must typecheck with zero errors, and the total error count in each project must not increase.
