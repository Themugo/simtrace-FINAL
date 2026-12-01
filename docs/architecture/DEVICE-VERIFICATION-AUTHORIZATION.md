# SIMTRACE — Device Verification and Authorization Architecture

## Canonical persistence

- `devices`: existing canonical Device collection/model.
- `devicetransfers`: existing canonical DeviceTransfer collection/model.
- `device_ownership_claims`: ownership claim records, reviewer assignment, evidence references and conflict state.
- `device_evidence`: private evidence metadata; provider object key is excluded from ordinary model selection.
- `device_disputes`: dispute reports, evidence links, reviewer assignment and resolution.
- `users`: existing legacy persisted User model/collection; no new User model introduced.
- `user_sessions`: existing UserSession collection now used for session-managed tokens.
- `notifications`: existing Notification model for in-app dispute notifications.
- `auditlogs`: existing AuditLog model for security actions.

## Ownership state transitions

`registered -> evidence submitted -> pending_manual_review -> verified | rejected`

An ownership claim is a separate record and does not itself change device ownership. A conflicting claim is flagged and blocks approval while another claimant remains active.

Legacy `evidenceReference` values are accepted for compatibility, but reviewer approval requires `DeviceEvidence` records that are private, available and malware-scanned clean.

## Evidence pipeline

`upload intent -> private provider upload -> provider integrity verification -> quarantine -> malware scan -> available/clean`

The active default adapters are deliberately unconfigured. They return HTTP 503 instead of fabricating an upload/download URL or a scan result.

Provider contract methods:
- Create private upload intent.
- Verify uploaded object hash and size.
- Create short-lived private download.
- Delete private object.

Scanner contract:
- Scan a private object and return clean/infected, scanner engine and scan timestamp.

## Authorization path

The active device router applies JWT authentication and persisted-account validation. `deviceAuthorization.service.ts` evaluates device state and user-specific access. Resource routes use that policy for reads, evidence, transfers, delegation and dispute operations.

Sensitive owner actions require `ownershipVerificationStatus=verified`. Current owner is derived from the persisted Device record, not a request body. Organization access requires a device grant and a fresh active membership lookup.

## Authentication

The active modular `/api/auth` router reuses the existing legacy persisted auth routes. Session-managed tokens are persisted as SHA-256 hashes in `user_sessions`; middleware checks hash, expiry, account state and tokenVersion. Refresh rotates the token hash; logout removes the current session; logout-all/password changes invalidate tokenVersion and clear sessions.

## Deployment dependencies

- MongoDB.
- JWT secret and `DEVICE_IDENTIFIER_HMAC_KEY`.
- Approved private evidence object-storage provider.
- Malware scanner provider.
- Optional manufacturer/retailer/carrier verification adapters.
- Existing notification infrastructure.
- Correct Node 20 runtime and clean dependency lock/install.

Do not mark external integrations active until their credentials, callbacks, access controls and failure behavior have been tested.
