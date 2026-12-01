# SIMTRACE Device Ownership Model — Phase 2

## State model

Device status values include: `pending_registration`, `pending_verification`, `active`, `suspended`, `stolen`, `lost`, `recovery_in_progress`, `recovered`, `blacklisted`, `inactive`, `ownership_transfer_pending`, `transferred`, `removed`, and `revoked`.

Ownership verification states: `not_submitted`, `pending_manual_review`, `verified`, `rejected`, `expired`.

Registration does not prove ownership. New records start as `pending_verification` + `not_submitted`.

## Ownership transitions

1. Registration creates a record for the authenticated, persisted account.
2. The owner submits a verification method and opaque evidence reference.
3. Verification remains pending manual review until a reviewer explicitly records a decision.
4. A verified owner may initiate a transfer to an existing persisted account.
5. A `DeviceTransfer` record stores the sender, recipient, two-party confirmation and transfer state. The recipient must accept.
6. Device ownership changes only through a conditional update matching the expected current owner and pending-transfer status; the transfer record is then marked completed.
7. The transfer is recorded in ownership history.
8. Removing a device soft-removes the account association; the record is retained to prevent silent re-claiming and preserve audit history.

## Conflict handling

- Duplicate IMEI/identifier registration returns a generic conflict response, independent of whether the existing record belongs to the same or another account.
- Ownership claims store an HMAC identifier digest, claimant, method and opaque evidence reference; they do not store the submitted raw IMEI.
- Claims do not automatically change ownership. A privileged manual review is required.
- Cross-account device reads return not-found to avoid device/account enumeration.

## Important limitations

- Legacy raw IMEI data remains in the collection for compatibility and is not encrypted at rest yet.
- Existing legacy `DeviceTransfer` documents may use `userId` as the sender field; the canonical model retains this field and the service supports it as a compatibility fallback.
- Existing legacy device records may not contain `imeiHash`; run the migration script in dry-run mode and review collisions before using `--apply`.
- The active login endpoint still fails closed (503) in this baseline; device routes additionally require a matching persisted user record and token-version match, but full Phase 1 session lifecycle remains outstanding.
