# Change Manifest — SIMTRACE End-to-End Checkpoint

## Added
- `backend/src/models/pushTicket.model.ts`
- `backend/src/workers/commercial.worker.ts`
- `backend/__tests__/notification-push.test.ts`
- `mobile/src/api/notifications.ts`
- `mobile/src/screens/notifications/NotificationsScreen.tsx`
- `docs/SIMTRACE_END_TO_END_IMPLEMENTATION_CHECKPOINT_20261128.md`

## Updated
- `backend/src/server.ts`
- `backend/src/routes/index.ts`
- `backend/src/routes/commercial.routes.ts`
- `backend/src/services/notificationProviders.service.ts`
- `backend/src/workers/notification.worker.ts`
- `backend/package.json`
- `mobile/App.tsx`
- `mobile/package.json`
- `mobile/src/api/client.ts`
- `mobile/src/api/commercial.ts`
- `mobile/src/api/institutional.ts`
- `mobile/src/api/intelligence.ts`
- `mobile/src/screens/billing/BillingScreen.tsx`
- `mobile/src/screens/dashboard/DashboardScreen.tsx`
- `mobile/src/screens/evidence/EvidenceScreen.tsx`
- `mobile/src/services/notificationService.ts`
- `scripts/e2e/commercial-static-audit.mjs`
- `scripts/e2e/web-mobile-commercial-integration-audit.mjs`
- `supabase/migrations/20261128030000_commercial_final_completion.sql`

## Important behavioral boundaries
- Commercial worker uses durable database state; no in-memory schedule is treated as authoritative.
- Ambiguous email outcomes are not automatically retried.
- Live provider selection remains subject to backend provider certification and the global live-payment release gate.
- Mobile financial and authorization-sensitive requests are not replayed from offline queues.
- Expo push receipt success is recorded as provider acceptance, not confirmed handset delivery.
