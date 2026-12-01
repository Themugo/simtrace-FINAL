# SIMTRACE Phase 9 — Security Review

Implemented controls:

- Notification routes require JWT authentication and persisted-account middleware.
- Inbox reads, mark-read and acknowledgement are scoped by authenticated user ID.
- Administrative queue statistics and replay require `admin` or `super_admin`.
- Recipient IDs are set by trusted route/service logic, not notification API request bodies.
- Email/SMS require verified contact fields and user opt-in.
- Critical events bypass quiet hours/category preferences but remain restricted to the event's server-resolved recipients.
- Notification content is generic for evidence security events; no evidence bytes, raw coordinates or secrets are inserted.
- Provider credentials are environment-only and excluded from the project archive.
- Preference changes, acknowledgement and dead-letter replay are audit logged.
- Outbox and delivery identifiers are unique to suppress duplicate logical work.

Outstanding security work:

- Provider webhook signature and replay protection is not implemented because delivery callbacks are not configured.
- Full administrative template/policy editing is not exposed; policies are code-defined.
- Organization/tenant scoping requires a future pass for multi-organization notification recipients; current data model preserves the legacy optional organization ID but route ownership is user-scoped.
- External provider crash-window duplicates remain possible; do not claim exactly-once delivery.
