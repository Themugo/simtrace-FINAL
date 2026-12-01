# Phase 5 Change Manifest

## New backend source
- `backend/src/models/location.model.ts` — consent, tracking-session, encrypted-location and access-audit models/indexes.
- `backend/src/routes/location.routes.ts` — authenticated consent, revocation, session, ingestion, current/last-known/history, provider-status, legal-hold and admin-audit APIs.
- `backend/src/services/locationEncryption.service.ts` — AES-256-GCM coordinate envelope; requires `LOCATION_ENCRYPTION_KEY`.
- `backend/src/services/locationProvider.service.ts` — provider adapter contract and truthful status registry.
- `backend/src/services/locationAccess.service.ts` — central revocation/pause helpers for ownership lifecycle changes.
- `backend/scripts/migrate-phase5-location.ts` — idempotent collection/index migration.
- `backend/scripts/retain-phase5-location.ts` — dry-run-first retention cleanup excluding active recovery cases and legal holds.
- `backend/__tests__/location-encryption.test.ts` — encryption, tamper and missing-key tests.

## New frontend and documentation
- `app/location/page.tsx` — consent grant/review/revoke interface.
- `app/admin/location/page.tsx` — provider status, audit metadata and reasoned legal-hold governance UI.
- `docs/audit/PHASE-5-API.md`
- `docs/audit/PHASE-5-CHANGE-MANIFEST.md`
- `docs/audit/PHASE-5-CONSENT-PERMISSION-MATRIX.md`
- `docs/audit/PHASE-5-IMPLEMENTATION-REPORT.md`
- `docs/audit/PHASE-5-LOCATION-ARCHITECTURE.md`
- `docs/audit/PHASE-5-PRODUCTION-READINESS.md`
- `docs/audit/PHASE-5-PROVIDER-STATUS.md`
- `docs/audit/PHASE-5-SECURITY-PRIVACY-REPORT.md`
- `docs/audit/PHASE-5-TEST-REPORT.md`

## Updated existing files
- `.env.example` and `env.production.template` — document the required location-encryption key and retention configuration.
- `backend/src/routes/index.ts` — mounts `/api/location`.
- `backend/src/models/index.ts` — exports Phase 5 models.
- `backend/src/routes/recovery.routes.ts` — owner-confirmed recovery stops active recovery-purpose sessions, revokes recovery-purpose consent and writes an audit event.
- `backend/src/routes/device.routes.ts` and `backend/src/services/deviceTransfer.service.ts` — pause location sessions during pending transfer and revoke old access on ownership change/removal.
- `components/Nav.tsx` and `src/App.tsx` — add the Location Permissions page to navigation and routing.
- `mobile/app.json` — explicit location permission disclosures and native background-location configuration.
- `mobile/src/services/locationTracking.ts` — replaces the legacy IMEI-only ping flow with authenticated consent/session APIs, separate OS permission prompts, foreground/background collection and fail-closed stop handling.
- `mobile/src/screens/devices/DeviceTrackingScreen.tsx` — uses server-authorized location/history, shows accuracy/source/age and requires a consent reference before starting.

## Preservation
The Phase 4 full ZIP was extracted as the baseline. Every baseline file remains in the updated project; no Phase 4 file was intentionally deleted. Prior phase archives were not overwritten.
