# Staff invitation lifecycle

**Status: PARTIAL — existing-account invitations retained and hardened.**

The existing institutional invitation flow requires an already registered SIMTRACE user ID, stores the target user ID, sets a seven-day expiry, queues a notification through the existing outbox, and requires that authenticated user to accept. Acceptance is conditional on `status=invited`, matching user ID and unexpired invitation, and now uses a conditional `findOneAndUpdate` to prevent duplicate acceptance. Suspended/terminated organizations cannot accept new invitations. Active/suspended memberships cannot be overwritten by a new invitation.

This is not an email-only invitation system and does not implement hashed external invitation tokens. Resend/revoke token lifecycle remains limited by the existing user-ID-bound model. Notification status must be read from the actual outbox/provider lifecycle, not inferred from enqueue.
