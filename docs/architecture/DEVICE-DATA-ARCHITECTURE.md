# SIMTRACE Device Data Architecture — Phase 2

**Status:** PARTIALLY VERIFIED — source implementation added; dependency installation and runtime tests blocked.

## Ownership and compatibility

The active modular backend now owns the canonical `Device` Mongoose model at `backend/src/models/device.model.ts`, using the existing MongoDB `devices` collection. The legacy `backend/db/index.ts` export now re-exports that model instead of defining a second Device model. `backend/models/Device.ts` also re-exports the canonical model while retaining its legacy TheftReport and Alert schemas.

Existing fields used by older workflows are retained (`imei`, `serialNumber`, `make`, `model`, `owner`, `status`, `deviceKey`, `fingerprint`, `lastSeen`). New fields cover category, display name, verification status and requests, ownership history, authorized managers, registration source and association state. Pending transfers are stored in the existing `devicetransfers` collection, now exposed through one canonical modular `DeviceTransfer` model.

## Identifier handling

- The internal `imei` field remains for compatibility with legacy services and is never serialized by the new modular device API.
- `imeiHash` stores a deterministic HMAC-SHA256 digest for duplicate detection.
- Production device registration requires a separate `DEVICE_IDENTIFIER_HMAC_KEY` of at least 32 characters; without it, the device-registration/claim operation fails closed with HTTP 503 while the rest of the backend can still start.
- Development/test may derive the HMAC key from the existing development JWT secret when no dedicated key is supplied.
- The existing raw IMEI data is not yet encrypted at rest. A controlled migration is needed because legacy tracking/intelligence workflows still query the raw field. Do not claim encryption-at-rest certification.

## Account relationships

- `owner` is the canonical account owner (MongoDB ObjectId referencing the existing `users` collection).
- `authorizedManagers` represent delegated access, not ownership.
- Manager scopes are `view` and `manage`; grants have a relationship, grantor, timestamps, optional expiry and revocation timestamp.
- A family/caregiver grant is an explicit owner-authorized delegation to an existing account; it does not itself prove legal guardianship or enable location tracking.
- Organization grants require both users to be active members and the grantor to be an organization owner/admin; membership is rechecked on each access.
- Ownership changes are recorded in `ownershipHistory`.
- Transfers reuse the existing `DeviceTransfer` collection and require the current owner to initiate and the persisted recipient account to accept. Legacy sender `userId` fields remain supported.

## Verification

No manufacturer or carrier provider is configured in this source archive. Registration therefore remains `pending_verification`; a submitted evidence reference enters `pending_manual_review`. Only an administrator action that explicitly asserts `evidenceReviewed: true` can change the state to verified/rejected. An evidence-upload/storage provider and reviewer workflow UI remain external implementation requirements.
