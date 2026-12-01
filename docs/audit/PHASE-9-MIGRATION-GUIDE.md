# SIMTRACE Phase 9 — Migration Guide

1. Back up the target MongoDB database.
2. Deploy the Phase 9 code and configure the existing Phase 8 MongoDB replica-set URI.
3. From `backend`, run `npm run migrate:phase9-notifications` to create/verify notification indexes.
4. Configure provider credentials only after sender/account verification.
5. Restart backend processes; the durable notification worker starts automatically.
6. Verify `/api/alerts/unread-count` as an authenticated user and `/api/admin/notification-operations` as an admin.

The migration creates indexes only. It does not delete, rewrite or backfill existing legacy notifications. Existing direct notification records remain readable through the unified alerts API.
