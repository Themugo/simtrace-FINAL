# Phase 6–7 Change Manifest

## New
- `backend/src/models/familySafety.model.ts`
- `backend/src/routes/family-safety.routes.ts`
- `backend/__tests__/phase6-7-family-safety.integration.test.ts`
- `backend/scripts/migrate-phase6-7-family-safety.ts`
- `docs/audit/PHASE-6-7-IMPLEMENTATION-REPORT.md`
- `docs/audit/PHASE-6-7-TEST-REPORT.md`
- `docs/audit/PHASE-6-7-CHANGE-MANIFEST.md`

## Modified
- `backend/package.json`
- `backend/src/models/index.ts`
- `backend/src/routes/index.ts`
- `backend/src/routes/location.routes.ts`
- `backend/src/routes/notification.routes.ts`
- `backend/src/models/notificationPreference.model.ts`
- `backend/src/services/notification.service.ts`
- `backend/src/events/notification.events.ts`
- `app/admin/safeguarding/page.tsx`
- `backend/src/workers/notification.worker.ts`
- `app/guardian/page.tsx`
- `app/profile/page.tsx`
- `app/alerts/page.tsx`
- `src/App.tsx`
- `components/Nav.tsx`

## Architectural notes
- Reuses the existing MongoDB notification outbox, notification models, delivery adapters and worker.
- Adds family domain persistence and routes to the existing modular Express runtime.
- Extends the existing location consent system rather than creating a second location pipeline.
- Keeps guardian/dependent activation behind a persisted administrative safeguarding review.
