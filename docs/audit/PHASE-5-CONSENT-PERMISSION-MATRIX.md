# Phase 5 Consent and Permission Matrix

| Operation | Required basis |
|---|---|
| Create consent | Authenticated persisted account; current verified device owner; recipient account exists; explicit purpose/scopes/expiry |
| Start session | Current verified owner; active consent; `updates` scope; bounded session expiry; idempotency key |
| Submit foreground location | Current verified owner; active session; unexpired consent; `updates` scope; OS foreground permission on device |
| Submit background location | All foreground checks plus `background` consent scope and OS background permission |
| View current location | Verified owner or recipient with active `current` scope |
| View last-known location | Verified owner or recipient with active `last_known` scope (current endpoint currently uses `current`; a separate last-known-only route remains to be added) |
| View history | Verified owner or recipient with active `history` scope |
| Revoke | Consent owner; revocation invalidates related sessions and future reads by recipient |
| Admin audit | `admin` or `super_admin`; audit metadata only, no coordinate access |

Device ownership alone does not authorize another person's device. Organization membership does not create consent. A security hold or active dispute blocks location access. Lost-device recovery requires a recovery-purpose consent and an active recovery case for a device in `lost` state.
