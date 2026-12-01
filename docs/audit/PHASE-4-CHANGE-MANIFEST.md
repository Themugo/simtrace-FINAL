# Phase 4 Change Manifest

## New files
- `backend/src/models/lostDeviceReport.model.ts` — persisted lost-device report and recovery case schema.
- `backend/src/routes/recovery.routes.ts` — owner and reviewer API lifecycle, including case-scoped evidence metadata and private download authorization.
- `backend/__tests__/recovery.routes.test.ts` — integration test source for reporting, access control, recovery, confirmation and reviewer workflow.
- `backend/scripts/migrate-phase4-lost-device-reports.ts` — duplicate check and index migration.
- `app/recovery/page.tsx` — owner reporting and recovery workspace.
- `app/admin/recovery/page.tsx` — restricted reviewer queue.
- `docs/audit/PHASE-4-IMPLEMENTATION-REPORT.md`
- `docs/audit/PHASE-4-TEST-REPORT.md`
- `docs/audit/PHASE-4-SECURITY-VERIFICATION.md`
- `docs/audit/PHASE-4-RECOVERY-LIFECYCLE.md`
- `docs/audit/PHASE-4-PERMISSION-MATRIX.md`
- `docs/audit/PHASE-4-CHANGE-MANIFEST.md`

## Updated files
- `backend/src/routes/index.ts` — mounts `/api/recovery`.
- `backend/src/models/index.ts` — exports the new report model.
- `src/App.tsx` — routes `/recovery` and `/admin/recovery`.
- `components/Nav.tsx` — adds recovery workspace and admin queue navigation.
- `app/report/page.tsx` — redirects legacy reporting UI to Phase 4.
- `backend/routes/imei.ts` — disables unsafe legacy IMEI upsert report endpoint.
- `backend/__tests__/imei.test.ts` — updates legacy endpoint regression coverage.
- `lib/api.ts` — removes deprecated report-stolen helper.

## Preserved
All Phase 3 files and functionality remain in the full project baseline. No Phase 3 files or previous delivery archives were intentionally removed.
