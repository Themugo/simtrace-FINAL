# SIMTRACE Institutional & Telecom Integrations — Implementation Report

**Foundation archive:** `SIMTRACE-PHASE6-7-ALERTS-FAMILY-SAFETY-IMPLEMENTATION-20261128.zip`  
**Phase:** Institutional & Telecom Integrations  
**Implementation date:** 2026-11-28  
**Architecture preserved:** Vite/React SPA + React/Next-compatible page modules; Express/TypeScript modular backend; MongoDB/Mongoose.

## 1. Baseline audit

The supplied Phase 6–7 project already contained:
- Active modular backend route registry in `backend/src/routes/index.ts`.
- Persisted-account authentication and server-derived roles in `backend/src/middleware/auth.middleware.ts` and `persistedAccount.middleware.ts`.
- Family-specific directional consent, guardian review and location-consent enforcement in `familySafety.model.ts` and `family-safety.routes.ts`.
- Durable notification outbox, delivery records, worker, email/SMS adapters and escalation logic.
- Existing organization/telecom models and legacy partner screens in the older `backend/models` and `app/partners` area.
- A partner portal that expected `/api/partner/*` endpoints, but no matching route mounted in the active modular API registry.

The organization and telecom models in the older backend are not used as the active authorization foundation for this phase. Their structures mix subscription/tenant settings with integration permissions and do not represent verified data-sharing agreements or legal authority. The new model set therefore records institutional access separately while leaving legacy tenant models untouched. Family consent is not reused as institutional consent.

## 2. Implemented additions

### Backend
- `backend/src/models/institutional.model.ts`: institutional partner, staff membership, agreement, scope grant, subject authorization, target-bound legal authority, access request, privacy/security compliance case, telecom provider onboarding and audit records.
- `backend/src/routes/institutional.routes.ts`: authenticated endpoints for partner onboarding, private evidence upload-intent/completion/download/rescan and health, verification review, staff invitations/acceptance, agreements, scope grants, subject authorization/revocation, legal authority review, access requests and drafts, information-request supplements, cancellation, maker-checker review, minimal disclosure execution, emergency post-event review, privacy requests, security incident response, provider onboarding and audit review.
- Mounted `/api/institutional` in the active route registry.
- Added a provider-neutral adapter contract in `backend/src/services/telecom/provider-adapter.ts`. The default adapter fails closed when a provider-specific approved implementation is absent.
- Added `runInstitutionalExpirySweep` to the existing notification worker lifecycle. It expires institutional verification, agreements, scope grants, subject authorizations, legal authority records and stale access requests; associated pending requests are cancelled or expired and audit events are written.
- Added institutional notification preference category and durable outbox events for application submission, verification decision, agreement lifecycle, scope grant/revocation, staff invitation, legal-authority review, provider onboarding, request decision, disclosure completion and expiry enforcement.
- Added non-destructive index migration `backend/scripts/migrate-phase-institutional-integrations.ts` and script `npm run migrate:institutional`.

### Frontend
- Added `/institutional` institutional workspace with registration, private evidence vault/upload, clean verification evidence attachment, agreement drafting, staff invitation, scoped request submission, direct subject authorization and revocation history.
- Added `/admin/institutions` governance console with verification review, institution suspension/termination, agreement lifecycle controls, scope grant, legal-authority review, provider onboarding status, access-request maker-checker review, privacy-case review and security incident response.
- Registered both pages in `src/App.tsx` for the existing SPA router.
- Added typed convenience methods to `lib/api.ts` while retaining the legacy `/partners` screen and its routes.

## 3. Authorization design

A request must be checked against an active and verified institution, active agreement, active scope grant, approved purpose, target subject, applicable subject authorization or independently verified legal authority, and expiry/revocation state. Checks are performed at submission, approval and execution.

Direct subject consent can only be created by the authenticated subject for their own user ID. Guardian/legal/emergency bases require authorized SIMTRACE review; legal-process and emergency bases require a verified legal-authority record. Family consent remains a distinct system.

Maker-checker checks prevent the applicant from approving their own institutional verification, agreement drafter from activating or granting scopes on their own agreement, legal authority submitter from verifying their own evidence, and access-request submitter from approving their own request.

## 4. Disclosure boundary

The only executable integration capability in this release is `account.verify`, which returns a minimal boolean and records `account_exists` as the disclosed field. It does not return a name, email, phone, family record, location, device history or other profile data.

Other scope types are catalogued but fail closed at execution until a specific internal handler or provider adapter is implemented and certified. No subscriber location, call/SMS content, SIM registration or live network data API is claimed or called.

## 5. External provider research

- Safaricom's public Daraja portal describes API products for Safaricom/M-PESA application integration, particularly payment integration and sandbox application testing. It does not establish SIMTRACE entitlement to subscriber location, call/SMS records or SIM-registration data: https://developer.safaricom.co.ke/apis
- Airtel Africa's developer portal requires country/OpCo selection (including Kenya) before proceeding with applications. This confirms a country-specific onboarding route, not a SIMTRACE subscriber-data product entitlement: https://developers.airtel.africa/login
- No public, verified Telkom Kenya developer API product suitable for the proposed SIMTRACE device/SIM verification or subscriber-data use case was established in this research pass. Direct provider engagement is required.
- Kenya ODPC's Data Sharing Code describes routine and exceptional data sharing, and states that routine sharing arrangements require data-sharing agreements, written requests, data-subject transparency and safeguards: https://www.odpc.go.ke/wp-content/uploads/2025/03/FINAL-DATA-SHARING-CODE.pdf
- ODPC publishes the Data Protection Act 2019 and the 2021 regulations as the Kenyan regulatory framework: https://www.odpc.go.ke/data-protection-laws-kenya/
- Section 43 of the Act sets the controller notification window at 72 hours; processors notify the controller without delay and, where reasonably practicable, within 48 hours. The 2026 ODPC policy guidance explains these roles and subject communication: https://odpc.go.ke/wp-content/uploads/2024/02/TheDataProtectionAct__No24of2019.pdf and https://odpc.go.ke/wp-content/uploads/2026/07/ODPC-%E2%80%93-Guidance-Note-for-Data-Protection-Policies.pdf
- ODPC's breach notification form distinguishes reporting by a data controller from reporting by/on behalf of a processor: https://www.odpc.go.ke/report-a-data-breach/
- ODPC data-subject rights include being informed, access, objection, correction, deletion of false or misleading data, portability and restriction; it also describes exercise by a duly authorized person for a minor or a person requiring representation: https://odpc.go.ke/rights-of-a-data-subject/ and https://odpc.go.ke/data-protection-statement/

These sources support the provider onboarding distinction and privacy-by-design controls. They do not constitute a legal opinion or provider approval.

## 6. Privacy and incident response boundary

Privacy requests are recorded and reviewed, but data access exports, corrections and deletion operations must be fulfilled by the relevant approved data operations process; this phase does not automatically delete account/device/family data. Personal-data breach and security incident records capture triage, containment, internal review SLA and regulator-notification assessment/evidence. Where the institution records SIMTRACE's role as controller, the system tracks 72 hours from discovery; where the role is processor, it tracks 48 hours to notify the controller, reflecting Section 43. If the role is unknown, no statutory due timestamp is invented and the case remains for legal/compliance assessment. The platform does not determine the legal role or whether a regulator notice is required and does not automatically submit notices to ODPC.

## 7. Remaining external dependencies

- Qualified Kenyan legal review of agreement templates, lawful bases, guardian/parental authority, emergency access, retention and institutional disclosure policies.
- Actual institutional registration evidence, official signatories and executed agreements.
- Provider-specific product approval, contracts, sandbox credentials and production credentials.
- Provider-specific webhook signature schemes and secrets. The generic webhook endpoint rejects events until an adapter is configured.
- Evidence upload/download has been wired to the existing private S3-compatible storage and ClamAV scanning services. Real upload, malware scan, signed download and browser CORS tests remain blocked until the bucket, credentials, CORS origin and ClamAV daemon are configured. Evidence retention/deletion automation is not implemented; legal hold metadata is present but requires an approved retention workflow.
- Provider-specific device/SIM verification handlers remain disabled pending evidence of product capability and lawful entitlement.

## 8. Release state

Source implementation is present. Static TypeScript/TSX transpilation passed for the changed files. Full type-check, automated tests, database migration execution, browser tests and provider sandbox certification remain blocked/not run in this environment because dependency installation did not complete and no MongoDB/provider credentials are available. Do not treat this archive as production-certified.
