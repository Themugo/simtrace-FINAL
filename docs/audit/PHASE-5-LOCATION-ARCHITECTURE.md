# Phase 5 Location Architecture

## Trust boundaries

1. Native device client obtains location only after the operating system grants foreground permission; background permission is separately requested only when background scope is explicitly selected.
2. Client authenticates to SIMTRACE and submits against a server-issued tracking session.
3. Backend checks persisted account, verified current device ownership, device security state, consent, scope, expiry and session state for every submission.
4. Coordinates are encrypted with AES-256-GCM before MongoDB persistence. Plain coordinates are not stored in location record fields.
5. Read APIs decrypt only after owner or named-recipient authorization and record a location-access audit event.

## Core entities

- `LocationConsent`: device, owner, named recipient, purpose, scopes, grant/expiry/revocation and state history.
- `TrackingSession`: owner, device, consent, purpose, scopes, bounded expiry, status and idempotency key.
- `LocationRecord`: encrypted coordinate envelope, accuracy, source, capture/receipt times, collection method, quality, integrity status and retention hold.
- `LocationAccessAudit`: actor, device, action, purpose, outcome, timestamp and request metadata.

## API authorization

All routes use existing `authenticate` and `requirePersistedAccount` middleware. Device collection and session control require current verified owner. Location reads permit either the verified owner or a recipient with active consent and the exact requested scope. Disputes and security holds suspend read/collection access.

## Accuracy

`HIGH_CONFIDENCE` means source-reported accuracy <=25m and a non-stale reading; `MODERATE_CONFIDENCE` <=100m; `LOW_CONFIDENCE` >100m; `STALE` older than five minutes; unknown source is marked `UNVERIFIED`. These are SIMTRACE display categories, not guarantees of real-world precision. Client-submitted records remain `UNVERIFIED` because no device attestation or signed provider callback is configured. Movement above 100m/s is flagged `SUSPICIOUS`; it is not conclusive spoofing detection.

## Provider status

- Expo native OS location: implemented in mobile source, runtime not verified.
- Carrier/manufacturer/MDM/third-party providers: not configured.
- IMEI: identifier only, not a location source.
