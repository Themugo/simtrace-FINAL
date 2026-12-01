# SIMTRACE Device Ownership Security — Phase 2

## Implemented in source

- Device API requires a signed bearer token and a matching persisted user document.
- The persisted account gate reads role and token version from the `users` collection; it rejects unknown, disabled, suspended or revoked-version accounts.
- Role checks use the persisted role rather than the JWT role.
- Device reads are owner- or explicitly delegated-manager-scoped.
- Cross-account detail lookup returns 404.
- Ownership-changing operations are owner-only, except explicitly role-restricted manual review.
- Registration conflicts do not reveal whether another account owns the identifier.
- New API responses mask IMEI and serial identifiers and do not return device keys, phone numbers, fingerprints or raw evidence references.
- Device identifiers are HMACed for new registration and claim matching.
- Removal is a soft removal and preserves the ownership history.
- Audit writes are required before a successful response; an audit write failure returns a 503 rather than claiming success.

## Not certified

- Full Phase 1 authentication is not implemented in this source baseline: active `/api/auth/login` returns 503.
- Persisted refresh-session validation is not implemented in the existing authentication middleware.
- Production HMAC key provisioning has not been verified; registration/claim routes remain fail-closed until configured.
- Existing raw IMEI and serial values remain in MongoDB for legacy compatibility; at-rest encryption and key rotation are outstanding.
- Evidence upload/storage and actual external carrier/manufacturer verification are not configured.
- AuditLog is append-only by application convention only; database-level immutability/retention controls have not been verified.
- No production database, account or deployment was accessed.


## Family and organization boundaries

- Family/caregiver access is only a scoped delegation explicitly granted by the device owner; it is not proof of legal guardianship and does not grant tracking, sensor or evidence access.
- Organization access requires an active organization membership for both the owner/grantor and the target account, with the grantor holding an owner/admin role.
- Organization membership is rechecked on each device read/update; a removed membership stops delegated access.
