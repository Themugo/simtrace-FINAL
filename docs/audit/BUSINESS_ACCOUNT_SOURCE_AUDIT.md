# SIMTRACE Business Account — Source Audit and Implementation Checkpoint

Date: 2026-11-29
Foundation: `SIMTRACE-PERSONAL-ACCOUNT-SAFETY-END-TO-END-CHECKPOINT-20261129(1).zip`
Foundation SHA-256: `04768604ca0cfe59b531c6a7e79347a155bb23007e115a0b5d7a3d975b09e04c`

## Source findings

### Existing canonical infrastructure
- `backend/src/routes/institutional.routes.ts` is mounted through `backend/src/routes/index.ts` at `/api/institutional`.
- The institutional router is authenticated and uses persisted-account authorization (confirmed by `scripts/e2e/institutional-static-audit.mjs`).
- `GET /api/institutional/dashboard` returns visible organizations, agreements, requests, grants, provider records and aggregate counts.
- `GET /api/institutional/partners` returns organizations visible to the signed-in member.
- `POST /api/institutional/partners` creates an organization and owner membership. Supported category includes `corporate`; status is submitted/pending pending review.
- `GET /api/institutional/partners/:partnerId/staff` returns organization staff membership records.
- `POST /api/institutional/partners/:partnerId/staff` invites an existing SIMTRACE account by user ID; invitee must accept.
- `PATCH /api/institutional/partners/:partnerId/staff/:memberId` supports controlled staff role/status updates.
- Existing institutional verification, agreements, evidence, legal authority, consent, disclosure, access-request and audit workflows remain in `/institutional`.

### Existing front-end surfaces
- `app/institutional/page.tsx` is a live institutional workflow using the canonical API.
- `app/partners/page.tsx` is a compatibility redirect to `/institutional`.
- `app/organization/page.tsx` was a mock subscription/customer-organization page. It hardcoded National Police Service identity, sample plan/pricing, sample usage, invoices, API keys and support tickets. It was not a valid generic business workspace.
- `app/admin/business/page.tsx` is an administrator business-intelligence screen, not a customer business portal.
- `src/App.tsx` is the active Vite SPA route registry and must be updated when adding route components.
- `lib/auth.tsx` provides the canonical authentication context and logout.
- `lib/api.ts` provides the shared authenticated API client.

## Implemented in this checkpoint
- Added `app/business/page.tsx` as the new organization-scoped Business Workstation.
- Added `/business` and `/business/*` route handling in `src/App.tsx`.
- Routed the legacy `/organization` path to the new Business Workstation instead of its mock National Police Service subscription page.
- Hid the public/global navigation and customer-success widget while the Business Workstation is active, so the workspace owns its navigation.
- Added functional grouped left navigation: Workspace, Device Operations, Customer Operations, Organization, Risk & Compliance, Account Management.
- Added responsive mobile sidebar/drawer.
- Added browser previous/next controls, section deep links, popstate handling and internal navigation event handling.
- Added signed-in user identity, session-protected access, logout and login redirect with a safe internal `next` parameter.
- Added live organization dashboard loading from `/api/institutional/dashboard`.
- Added organization registration using the existing `POST /api/institutional/partners` endpoint with the supported `corporate` category.
- Added real organization status display and organization selector.
- Added staff list using the existing organization-scoped staff endpoint.
- Added staff invitation using the existing endpoint. UI explains the API requires an existing SIMTRACE user ID and subsequent acceptance.
- Added profile and institutional verification hand-off to the existing `/institutional` workflow.
- Unsupported business inspection, business-scoped IMEI verification, report, customer transaction, branch and case workflows are explicitly labelled unavailable rather than populated with fake data or incorrectly reusing personal IMEI endpoints.

## Explicitly not implemented / not verified
The active backend route registry did not expose dedicated business-scoped endpoints for:
- Device inspection creation and history.
- Business-scoped device verification and entitlements.
- Customer records and transactions.
- Branch management and branch-scoped RBAC.
- Inspection report generation.
- Business device-risk case queue.
- Business-specific subscription/usage linkage.

These must be designed and implemented as a separate subsequent backend workstream after defining their data contracts and access controls. Personal-account IMEI lookup is intentionally not reused for business checks.

## Validation
- `node scripts/e2e/institutional-static-audit.mjs`: 31/31 PASS.
- `node scripts/e2e/platform-workspace-route-audit.mjs`: 5/5 PASS.
- `node scripts/e2e/enterprise-governance-honesty-audit.mjs`: 10/10 PASS.
- TypeScript compiler was invoked against changed TSX files. It could parse the sources but could not complete type-check because project dependencies and type declarations (`react`, `lucide-react`, `@types/node`, etc.) are not installed in this environment.
- Full frontend build, backend integration tests, database tests and browser tests were not run. The archive contains no `node_modules`, and a clean dependency installation was not performed in this checkpoint.

## Release classification
**PARTIAL — source checkpoint only.** The new workstation is connected to existing organization/staff APIs. It is not a complete business inspection platform and is not production-certified.
