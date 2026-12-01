# SIMTRACE Final Production Change Manifest — 28 November 2026

## Foundation

- Base archive: `SIMTRACE-END-TO-END-IMPLEMENTATION-CHECKPOINT-20261128.zip`
- Base SHA-256: `c948e178628a23deeb186b407b86b68e915092a989b8144b7516c8b7ced44070`

## Payment integrity

- `backend/src/commercial/paymentEvents.ts` and `backend/src/commercial/paymentFacts.ts`: successful events require exact amount, currency and provider transaction reference; mismatches reject before settlement.
- `backend/src/security/request-url.ts`, `backend/src/config/logger.ts`, `backend/src/middleware/error.middleware.ts`: redact callback tokens and sensitive query values from application request/error logging and not-found responses.
- `backend/__tests__/request-url-redaction.test.ts`: redaction regression tests.
- `backend/src/commercial/providers.ts`: Stripe checkout retrieval now returns amount/currency evidence.
- `backend/src/routes/commercial.routes.ts`: Stripe webhook and status query pass provider facts; M-Pesa callback verifies the checkout reference and passes amount/currency/receipt facts; M-Pesa status query alone cannot settle without amount/receipt evidence; BigInt status query payload serialization is safe.
- `backend/__tests__/commercial-payment-facts.test.ts`: tests amount/currency/reference validation.
- `backend/package.json`: registers payment fact tests in `test:commercial`.
- `scripts/e2e/payment-settlement-integrity-audit.mjs`: 13 payment-integrity and URL-redaction static assertions.
- `docs/PAYMENT_PROVIDER_CAPABILITY_MATRIX_20261128.md`: provider capability and onboarding matrix.

## Database and security

- Renamed `supabase/migrations/20260917040000_infra09_security_compliance.sql` to `supabase/migrations/20260917045000_infra09_security_compliance.sql` to remove duplicate migration version.
- Made `security_policy_versions_read` policy recreation idempotent.
- Updated `scripts/infra09/security-regression.mjs` and `scripts/infra09/validate-security-compliance.mjs` to reference the corrected migration name.
- Corrected INFRA-09 static validation so it recognizes the declared MongoDB operational store plus PostgreSQL commercial ledger rather than flagging all Mongoose usage as legacy; added hard-coded Mongo credential rejection and dual-store connection contract checks.
- `scripts/e2e/production-certification-preflight.mjs`: migration version, runtime, payment gate, responsive suite and permission preflight.
- `docs/DATABASE_MIGRATION_RLS_CERTIFICATION_20261128.md`: database inventory and runtime certification plan.

## Authentication and enterprise governance

- `backend/services/otp.ts`: cryptographic OTP generation, hashed storage, fail-closed provider configuration, provider delivery error handling and no development code echo.
- `backend/services/notify.ts`: SMS/email provider failures now propagate; SMS requires explicit Africa's Talking username and accepted-recipient status.
- `backend/routes/verification.ts`: rate-limited OTP send/check, existing active account requirement, contact verification and session issuance only after success.
- `backend/src/routes/auth.routes.ts`: mounted canonical verification routes.
- `backend/routes/auth.ts`: registration creates pending account without session; password login blocks unverified contact; removed automatic fake/async OTP behavior.
- `backend/src/routes/phone-verification.ts` removed; compatibility route exports delegate to canonical implementation.
- `backend/legacy/routes/phone-verification.ts`, `backend/legacy/routes/verification.ts`, `backend/legacy/services/otp.ts`, `backend/legacy/services/dashboardSecurity.ts`: legacy code paths delegate to canonical services.
- `backend/services/dashboardSecurity.ts`: dedicated `SECRET_HASH_KEY`, no development OTP logs, provider acceptance required, failed password-reset delivery recorded, correct official email recipient and explicit unconfigured lost-OTP notification state.
- `backend/legacy/routes/auth.ts`: old pre-verification session issuance path replaced with canonical auth router export.
- `backend/__tests__/enterprise.test.ts` and legacy duplicate: environment-driven test account rather than hardcoded demo credentials.
- `lib/api.ts`, `lib/auth.tsx`, `app/login/page.tsx`, `app/register/page.tsx`: real OTP request/check flow; session persisted only after verification.
- `app/onboarding/page.tsx`: auth guard, real device registration API, pending ownership status, no fake guardian/recovery/permissions/CEIR claims or demo IMEI.
- `app/enterprise/page.tsx`: replaced fabricated enterprise status data with an admin-protected, evidence-based not-connected/not-certified status view.
- `app/admin/users/page.tsx`: removed synthetic users and local-only role controls; added admin guard and explicit user-governance API gap notice.
- `app/admin/platform/page.tsx`: replaced hardcoded organizations, revenue, device and uptime values with a Super Admin-only fetch of `/api/commercial/admin/overview` and canonical ledger aggregates.
- `app/admin/business/page.tsx` and `app/admin/customer-success/page.tsx`: removed synthetic MRR/ARR/churn/ROI/customer-health metrics and now state the missing authoritative data sources.
- Removed mock-only `services/growthBusiness.service.ts` and `__tests__/growthBusiness.test.ts`.
- `docs/AUTHENTICATION_OTP_VERIFICATION_20261128.md`: auth flow changes and provider setup.
- `scripts/e2e/auth-otp-security-audit.mjs`, `scripts/e2e/onboarding-real-flow-audit.mjs`, `scripts/e2e/enterprise-governance-honesty-audit.mjs`: 34 additional static assertions.

## Web and platform workspace

- `e2e/responsive-certification.spec.ts`: 320/360/390/430, tablet and desktop overflow tests.
- `src/App.tsx`: added missing `TelecomDashboardPage` lazy import.
- `lib/api.ts`: added `platformWorkspace()` client method.
- `backend/src/routes/index.ts`: mounted `platform-integration.routes.ts`.
- `scripts/e2e/platform-workspace-route-audit.mjs`: five route/client/mount assertions.

## Mobile privacy and background safety

- `mobile/app.json`: removed broad SMS/telephony permissions, unused iOS Contacts permission description, Expo Router config plugin and typed-route setting.
- `mobile/src/screens/onboarding/PermissionRequestScreen.tsx`: removed legacy SMS/phone-state permission prompts; explicit OTP/manual verification copy.
- `mobile/src/screens/devices/AddDeviceScreen.tsx`: numeric IMEI validation.
- `mobile/src/services/deviceScanner.ts`: OS-exposed metadata only; no automatic IMEI/serial/MAC/SIM read, no stable device fingerprint, no fake storage/CPU values.
- `mobile/src/screens/onboarding/DeviceScanningScreen.tsx`: removed fake timed scan of inaccessible hardware identifiers.
- `mobile/src/screens/onboarding/DeviceReviewScreen.tsx`: IMEI is user-entered; fingerprint/storage limitations are disclosed.
- `mobile/src/services/backgroundLocationTracking.ts`: legacy raw `/track` implementation retired; wrapper requires an authorized consent session and uses canonical location service.
- `mobile/src/services/backgroundSIMDetection.ts`: fake placeholder identifiers retired; service fails closed.
- `mobile/src/services/backgroundEvidenceCapture.ts`: covert/background camera capture disabled; user-initiated evidence only.
- `mobile/src/services/backgroundPanicMode.ts`: unmounted legacy panic worker disabled; no raw location posting.
- `mobile/src/services/backgroundManager.ts`: no default background collection; location requires explicit consent scope and expiry; unsupported services fail closed.
- `scripts/e2e/mobile-permission-audit.mjs`: four permission checks.
- `scripts/e2e/mobile-background-safety-audit.mjs`: eight background safety checks.
- `docs/MOBILE_PERMISSION_PRIVACY_REVIEW.md`: mobile permission assessment.

## Unverified prototype retirement

- Redirected 24 unverified prototype routes (DPI, global ecosystem, capabilities, AI assistant, developer, marketplace, blockchain ledger, world map, SS7 docs, sovereign control plane, corporate, communications, ecosystem platform, SecOps, law-enforcement compliance, STOS, device DNA, telecom analytics, geoint, operations command/map/live and in-memory case-report pages) to the current evidence-based status or canonical workflow pages.
- Replaced `/dashboard` with a role-based redirect to `/admin` or `/devices`; removed unreferenced `components/OperationsRoom.tsx` and `services/geoint.service.ts` and the mock-only `__tests__/geoint.test.ts`, which contained synthetic support, location and carrier-tower data.
- `docs/UNVERIFIED_ROUTE_RETIREMENT_20261128.md`: route-by-route rationale and re-enablement conditions.
- `scripts/e2e/unverified-prototype-route-audit.mjs`: 18 redirect contract assertions.

## Reports and runbooks

- `docs/SIMTRACE_FINAL_PRODUCTION_CERTIFICATION_REPORT_20261128.md`
- `docs/SIMTRACE_FINAL_PRODUCTION_GAP_REGISTER_20261128.md`
- `docs/WEB_MOBILE_CROSS_PLATFORM_CERTIFICATION_20261128.md`
- `docs/FINANCE_TAX_LEGAL_PRIVACY_SECURITY_CLEARANCE_20261128.md`
- `docs/SIMTRACE_FINAL_PRODUCTION_DEPLOYMENT_RUNBOOK_20261128.md`
- `docs/SIMTRACE_FINAL_PRODUCTION_INCIDENT_RESPONSE_RUNBOOK_20261128.md`
- `docs/SIMTRACE_FINAL_PRODUCTION_BACKUP_RECOVERY_RUNBOOK_20261128.md`
- `docs/SIMTRACE_FINAL_APPROVAL_REGISTER_20261128.md`

## Configuration and safety

- `COMMERCIAL_LIVE_PAYMENTS_ENABLED=false` retained.
- No production credentials added.
- No provider integration is represented as sandbox- or production-certified without execution evidence.
