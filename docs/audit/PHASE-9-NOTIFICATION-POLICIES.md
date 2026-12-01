# SIMTRACE Phase 9 — Notification Policies

- Recipient IDs are resolved by trusted route/service code; the API does not accept arbitrary user-supplied recipient lists.
- In-app notifications are always retained for the authorized recipient. User preferences cannot disable this channel.
- Email is sent only when enabled in preferences and the user's email is verified.
- SMS is sent only when enabled and the user's phone is verified and normalized to E.164.
- Quiet hours suppress non-critical external email/SMS; critical alerts bypass quiet hours.
- Alert category preferences suppress non-critical categories only. Critical security/safety alerts bypass ordinary category preferences.
- Push is not available in this phase and must not be advertised as active.
- Critical alerts requiring acknowledgement carry an escalation deadline. Current escalation is a bounded one-time escalation to admin/super-admin users.
