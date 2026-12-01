# Institutional & Telecom Integration — Change Manifest

## Backend
- `backend/src/models/institutional.model.ts` — existing institutional domain model retained; no duplicate Organization/User/Family models added.
- `backend/src/routes/institutional.routes.ts` — hardened institutional roles, evidence permissions, agreement maker-checker, guardian evidence binding, legal authority validity, agreement purpose/category checks, executable scope gating, revocation protection and controlled reactivation.
- `backend/src/services/telecom/provider-adapter.ts` — existing provider-neutral fail-closed adapter retained; no live provider adapter falsely registered.
- `backend/src/workers/notification.worker.ts` — existing institutional expiry processing retained.
- `backend/scripts/migrate-phase-institutional-integrations.ts` — additive collection/index migration retained.
- `backend/__tests__/institutional-integrations.integration.test.ts` — regression coverage added for unsupported device-scope grants and independent agreement execution.
- `backend/package.json` — `test:institutional` script added.

## Frontend
- `app/institutional/page.tsx` — canonical institutional portal retained and responsive registration form adjusted.
- `app/admin/institutions/page.tsx` — canonical SIMTRACE governance console retained and narrow-screen review grids adjusted.
- `app/partners/page.tsx` — legacy mock registration replaced by compatibility redirect to `/institutional`.
- `app/telecom-portal/page.tsx` — legacy partner API portal replaced by compatibility redirect to `/institutional`.
- `app/telecom/dashboard/page.tsx` — unbacked legacy dashboard replaced by compatibility redirect to `/institutional`.
- `src/App.tsx` — legacy partner/telecom paths route to the canonical institutional portal.
- `components/LiveMap.tsx` and `components/ToastProvider.tsx` — stale socket event names replaced by authenticated `join_device_room` and `realtime_event` envelope handling.
- `app/developer/page.tsx`, `app/developers/page.tsx`, `app/law-enforcement/page.tsx`, `app/status/page.tsx` — unsupported public API host, subscriber-tracking and legacy partner endpoint claims corrected or marked unavailable pending approved implementation.
- `components/control-centre/WorkspacesGrid.tsx`, `components/control-centre/ControlCentreFooter.tsx`, `app/pricing/page.tsx`, `app/law-enforcement/page.tsx` — navigation links use the canonical institutional portal.

## Documentation and validation
- `docs/architecture/API-ROUTE-REGISTRY.md`
- `docs/architecture/DATABASE-MODEL-REGISTRY.md`
- `docs/integration/INSTITUTIONAL-TELECOM-PROVIDER-RESEARCH-2026-11-28.md`
- `docs/integration/INSTITUTIONAL-TELECOM-SETUP.md`
- `docs/audit/INSTITUTIONAL-TELECOM-IMPLEMENTATION-REPORT.md`
- `scripts/e2e/institutional-static-audit.mjs`

## Not included / not claimed
- No live Safaricom, Airtel Kenya or Telkom Kenya subscriber-data integration.
- No production telecom credentials or provider agreements.
- No real subscriber location, call-record, SMS-content or SIM-registration access.
- No legal determination or counsel approval.
- No claim that runtime, database, browser or provider sandbox tests passed.
