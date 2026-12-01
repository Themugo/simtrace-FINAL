# Institutional & Telecom Integrations — Change Manifest

| Area | Files | Change |
|---|---|---|
| Data models | `backend/src/models/institutional.model.ts`, `backend/src/models/index.ts` | Institutional partner, membership, agreement, scope, authorization, target-bound legal authority, access request, private evidence, compliance case, provider and audit schemas |
| API | `backend/src/routes/institutional.routes.ts`, `backend/src/routes/index.ts` | Authenticated institutional lifecycle API mounted under `/api/institutional` |
| Provider/evidence services | `backend/src/services/telecom/provider-adapter.ts`, `backend/src/services/deviceEvidenceStorage.service.ts`, `backend/src/services/deviceEvidenceScanning.service.ts` | Provider-neutral adapter registry; institutional uploads reuse the existing private S3-compatible evidence store and ClamAV scanner |
| Expiry/notifications | `backend/src/workers/notification.worker.ts`, `backend/src/models/notificationPreference.model.ts` | Scheduled expiry enforcement and institutional notification category/events |
| Migration | `backend/scripts/migrate-phase-institutional-integrations.ts`, `backend/package.json` | Non-destructive index migration and npm script |
| Tests | `backend/__tests__/institutional-integrations.integration.test.ts` | End-to-end API integration coverage (authored, not executed) |
| Institutional UI | `app/institutional/page.tsx` | Institutional portal, private evidence upload/download, staff invitation, agreements, requests, privacy cases, consent/revocation |
| Governance UI | `app/admin/institutions/page.tsx` | Verification, agreement, scope, provider, privacy-case, security-incident and request review; evidence infrastructure health |
| Frontend routing/API | `src/App.tsx`, `lib/api.ts` | SPA routes and centralized API helpers |
| Reports | `docs/audit/PHASE-INSTITUTIONAL-*.md` | Audit, implementation, test and change records |

No `.env`, provider credentials, `node_modules`, or generated backend `dist` files are included in the release archive.
