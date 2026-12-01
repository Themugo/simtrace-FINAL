# SIMTRACE Phase 5 — Location and Tracking Engine

**Status: IMPLEMENTED IN SOURCE — NOT RUNTIME-VERIFIED / NOT CERTIFIED**  
**Baseline:** Phase 4 full updated project  
**Scope:** Authenticated consent, session-bound location collection, encrypted coordinates, permission-scoped retrieval, native mobile collection, auditing and retention controls.

## Implemented

- New MongoDB models/collections: `LocationConsent`, `TrackingSession`, `LocationRecord`, `LocationAccessAudit`.
- Authenticated `/api/location` API mounted in the existing modular backend.
- Verified current device ownership required to create consent and tracking sessions; security holds, active disputes and ineligible device states fail closed.
- Consent is device-, recipient-, purpose-, scope- and expiry-bound. Revocation changes consent state, revokes associated active/paused sessions and is audited.
- Session creation requires an active unexpired consent with `updates` scope, a bounded expiry and an `Idempotency-Key`; pause, resume and stop are implemented.
- Location submissions require the authenticated device owner, an active session, unexpired consent, `updates` scope and `background` scope for background submissions.
- Coordinates are encrypted with AES-256-GCM before persistence. The key is supplied only through `LOCATION_ENCRYPTION_KEY` (64 hex characters); collection fails closed if missing or malformed.
- Location metadata records accuracy, source, capture/receipt times, collection method, quality and integrity status. Stale readings and suspicious movement are flagged, not treated as conclusive proof of fraud.
- Current and historical reads are authorization-scoped to the exact active consent IDs and requested scope. Recipients cannot use a newly granted consent to read history collected under a revoked consent. Administrators do not receive coordinate access by default. Device transfer initiation pauses active sessions; completed transfers, approved ownership claims, ownership-changing dispute decisions and device removal revoke previous location consents and sessions.
- Location history is bounded to 31-day query windows and supports cursor-based pages of 1–200 results.
- Native Expo client now uses authenticated `/location` APIs, explicit foreground permission, optional separately requested background permission, foreground watch updates and background updates only when explicitly enabled. The legacy IMEI-only `/track` mobile posting flow is no longer used by this client.
- Web `/location` page allows verified owners to grant, review and revoke named-recipient permissions. `/admin/location` provides provider status, location-access audit metadata and reasoned legal-hold controls without exposing coordinates. Navigation includes both pages.
- Provider status is explicit: native device-location adapter is implemented in client source; carrier, manufacturer/MDM and third-party providers are not configured.
- Idempotent migration script and dry-run-first retention script added. Retention excludes recovery-purpose consent records, active recovery cases and records with legal holds.
- Encryption unit-test source added.

## API surface

- `POST /api/location/consents`
- `GET /api/location/consents`
- `POST /api/location/consents/:id/revoke`
- `POST /api/location/sessions`
- `POST /api/location/sessions/:id/pause`
- `POST /api/location/sessions/:id/resume`
- `POST /api/location/sessions/:id/stop`
- `POST /api/location/locations`
- `GET /api/location/devices/:deviceId/current`
- `GET /api/location/devices/:deviceId/last-known`
- `GET /api/location/devices/:deviceId/history`
- `GET /api/location/providers/status`
- `PATCH /api/location/admin/records/:id/legal-hold` (admin/super-admin; reason required; no coordinate disclosure)
- `GET /api/location/admin/audit` (admin/super-admin only; no coordinates)

## Migration and retention

Run migration after configuring `MONGO_URI`:

`npx tsx backend/scripts/migrate-phase5-location.ts`

Retention is dry-run by default:

`npx tsx backend/scripts/retain-phase5-location.ts`

Execute deletion only after reviewing the dry-run:

`npx tsx backend/scripts/retain-phase5-location.ts --execute`

Set `LOCATION_RETENTION_DAYS` to the approved policy value. Recovery-related and legal-hold records are excluded.

## Important limitations

1. The mobile implementation is source-level only. No iOS/Android device, Expo build, OS permission prompt, background execution or battery behavior was exercised in this environment.
2. The backend migration was not run against MongoDB. Transactional behavior, indexes and TTL/retention operations need disposable replica-set integration testing.
3. No carrier, manufacturer, MDM, Wi-Fi positioning or third-party geolocation provider is onboarded. IMEI is not a location sensor.
4. The new consent page and mobile tracking screen are not fully connected as an end-to-end user journey in a running browser/device. The recipient account ID is required when granting a share.
5. Consent is recorded by the authenticated verified device owner; the current implementation does not yet include a recipient invitation-acceptance state machine or guardian-specific legal policy workflows.
6. Location encryption requires a production-managed `LOCATION_ENCRYPTION_KEY`. Key rotation, KMS/HSM integration, backup/restore and disaster recovery procedures must be completed before production.
7. The legacy handler `backend/routes/track.ts` remains in the source tree, but it is not mounted by the current modular `backend/src/routes/index.ts`. The Phase 5 mobile client no longer uses it. Confirm no external/legacy deployment mounts that handler, and retire or harden it before production.
8. The Phase 4 recovery workflow can use recovery-purpose consent and session APIs. Owner-confirmed recovery, owner withdrawal and reviewer rejection/closure stop active recovery-purpose sessions and revoke recovery-purpose consent. Automatic location activation, law-enforcement exceptional access and recipient notification integration are not implemented.
9. Location audit records are application-level append-only by convention; database-enforced immutability and independent audit export are not configured.
10. No production-ready claim is made.

## Production decision

**NOT PRODUCTION-READY.** Complete dependency installation, semantic type checks, all regression suites, backend integration tests, browser workflows, native iOS/Android builds and permission tests, MongoDB migration/retention verification, key management and legacy endpoint retirement before enabling this feature for real users.
