# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Executive finding
The repository is a React 19/Vite SPA with an Express 4 API and MongoDB/Mongoose as the primary device/account store. PostgreSQL is an additional backend connection used by commercial/financial capabilities. The active frontend entry is `src/main.tsx` → `src/App.tsx`; the active backend bootstrap is `backend/src/server.ts` → `backend/src/app.ts` → `backend/src/routes/index.ts`.

## Active frontend
- Root `package.json` identifies `vite`, `react`, `react-dom`, TypeScript, Vitest and Playwright. The app is not a Next.js runtime simply because `app/` contains route-like page files.
- `src/App.tsx` lazy-loads feature page modules. `/repairer` and `/repairer/*` are routed to `app/repairer/page.tsx`; this is active SPA content.
- Relevant page modules include `app/repairer/page.tsx`, `app/business/page.tsx`, `app/devices/page.tsx`, `app/devices/[id]/page.tsx`, `app/device-dna/page.tsx`, `app/admin/devices/page.tsx` and mobile device screens.
- `mobile/src/services/deviceScanner.ts` explicitly documents that IMEI and serial are not read from protected hardware APIs; the scanner returns empty identifier values and device metadata only.

## Active backend
`backend/src/server.ts` connects MongoDB, conditionally connects PostgreSQL when `POSTGRES_URL` is configured, creates the Express app, starts WebSocket, notification and commercial workers, then listens. `backend/src/app.ts` applies security, parsing, logging, rate limiting and mounts `apiRouter` at `/api`.
`backend/src/routes/index.ts` actively mounts:
| Prefix | Router source | Notes |
|---|---|---|
| `/api/devices` | `backend/src/routes/device.routes.ts` | Device records, claims, ownership verification, transfers, history, evidence, disputes |
| `/api/imei` | `backend/src/routes/imei.routes.ts` | IMEI policy and lookup/status paths |
| `/api/recovery` | `backend/src/routes/recovery.routes.ts` | Lost-device reports, recovery and reviewer actions |
| `/api/location` | `backend/src/routes/location.routes.ts` | Consent-controlled location sessions and records |
| `/api/business` | `backend/src/routes/business-inspection.routes.ts` | Business inspections, verification, reports, cases, entitlements |
| `/api/repairer` | `backend/src/routes/repairer.routes.ts` | Repair centre branches, dashboard, jobs, device-check attachment, diagnosis, quotations |
| `/api/institutional` | `backend/src/routes/institutional.routes.ts` | Business membership, branches/permissions, evidence, approvals, institutional governance |
| `/api/notifications` | `backend/src/routes/notification.routes.ts` | Notification access |
| `/api/commercial` | `backend/src/routes/commercial.routes.ts` | Subscription and commercial operations |
Other active mounts include auth, intelligence, AI, platform integrations, family safety and personal safety.

## Route registry (device/repairer critical routes)
All listed routes are declared in routers mounted by `routes/index.ts`; runtime reachability still requires deployed-server testing.
| Route | Method | Mounted source | Auth/permission model | Primary data |
|---|---|---|---|---|
| `/api/devices` | GET/POST | `device.routes.ts` | router auth; owner/device policy | Device |
| `/api/devices/claims` | POST | `device.routes.ts` | authenticated claimant | DeviceOwnershipClaim |
| `/api/devices/claims/mine` | GET | `device.routes.ts` | claimant scope | DeviceOwnershipClaim |
| `/api/devices/:id` | GET/PATCH/DELETE | `device.routes.ts` | owner/authorized manager/admin policy | Device |
| `/api/devices/:id/verification` | POST | `device.routes.ts` | ownership workflow | Device verification request |
| `/api/devices/:id/transfers*` | POST | `device.routes.ts` | sender/recipient workflow | Device ownership history/transfer state |
| `/api/devices/:id/history` | GET | `device.routes.ts` | owner/device-access scope | Device history + verification events |
| `/api/devices/:id/evidence/*` | POST/GET/PATCH | `device.routes.ts` | device access and evidence policy | DeviceEvidence, EvidenceCustodyEvent |
| `/api/devices/:id/disputes` | POST | `device.routes.ts` | device/dispute policy | DeviceDispute |
| `/api/recovery/reports*` | GET/POST | `recovery.routes.ts` | reporter and reviewer scopes | LostDeviceReport |
| `/api/business/inspections*` | GET/POST | `business-inspection.routes.ts` | persisted account, active verified organization, entitlement and membership permissions | BusinessInspection |
| `/api/business/cases*` | GET/PATCH | `business-inspection.routes.ts` | organization-scoped | BusinessInspectionCase |
| `/api/repairer/dashboard` | GET | `repairer.routes.ts` | repair-centre active/verified + `repair.jobs.read` | RepairJob aggregates |
| `/api/repairer/repair-jobs` | GET/POST | `repairer.routes.ts` | repair-centre membership, permission and branch scope | RepairJob |
| `/api/repairer/repair-jobs/:jobId/device-check` | POST | `repairer.routes.ts` | repair-job/organization scope | BusinessInspection + RepairJob.deviceVerification |
| `/api/repairer/repair-jobs/:jobId/transition` | PATCH | `repairer.routes.ts` | repair workflow permission | RepairJob.events/status |
| `/api/repairer/repair-jobs/:jobId/diagnosis` | POST | `repairer.routes.ts` | repair workflow permission | RepairJob.diagnosis |
| `/api/repairer/repair-jobs/:jobId/quotations*` | POST | `repairer.routes.ts` | repair workflow permission | RepairJob.quotations |

## Data stores and model families
- MongoDB/Mongoose: Device, DeviceOwnershipClaim, DeviceDispute, LostDeviceReport, DeviceEvidence, EvidenceCustodyEvent, RepairJob, BusinessInspection and its usage/case/report models, InstitutionalPartner/Member/Branch, LocationConsent/TrackingSession/LocationRecord/LocationAccessAudit, AuditLog, notification/outbox models.
- PostgreSQL: connected through `backend/src/db/postgres.ts` and `POSTGRES_URL`; source indicates canonical commercial ledger dependency. Do not assume device/repairer records are stored in PostgreSQL.
- Redis/BullMQ and other infrastructure dependencies appear in package manifests; actual worker/job topology must be verified against deployed environment.
- Neo4j/Kafka dependencies exist, but dependency presence is not proof that a device-history graph or event bus is active for this workflow.

## Existing vs legacy
The mounted `backend/src/routes/*` modules above are active by registration. Legacy directories and similarly named code must not be used as runtime evidence without a mount/import path. `app/repairer/page.tsx` is active through SPA routing. Device DNA UI/service code is not proof of active authoritative identity adjudication.

## Architecture gaps
1. No single canonical role-filtered device-history aggregation endpoint/service was identified.
2. `GET /devices/:id/history` is not a complete device encounter timeline; it is a limited owner/device-access history projection.
3. Repair intake stores masked identifiers/hashes and optional inspection linkage but lacks a durable canonical device reference on every repair encounter.
4. Business inspection currently accepts IMEI for verification, while repair intake permits IMEI or serial-only. These are not yet a unified multi-identifier check contract.
5. Repairer Device Intelligence UI is informational rather than a complete scan/history workspace.
6. Existing result semantics are internal SIMTRACE record checks, not external registry clearance.
7. Customer-originated approval evidence is not established by the staff-recorded quotation decision path.

## Runtime verification required
No live server, production DB, deployed browser, external registry, OEM or carrier provider was exercised in this checkpoint. Verify route behavior, Mongo indexes/migrations, branch isolation, subscription entitlements, notifications and browser journeys in a disposable environment before release.

## Exhaustive declared route inventory (source-level)
| Path | Method | Mounted source |
|---|---|---|
| `/api/devices/transfers/pending` | GET | `backend/src/routes/device.routes.ts` |
| `/api/devices` | GET | `backend/src/routes/device.routes.ts` |
| `/api/devices` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/claims` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/review/pending` | GET | `backend/src/routes/device.routes.ts` |
| `/api/devices/claims/pending` | GET | `backend/src/routes/device.routes.ts` |
| `/api/devices/claims/mine` | GET | `backend/src/routes/device.routes.ts` |
| `/api/devices/claims/:claimId/evidence` | PATCH | `backend/src/routes/device.routes.ts` |
| `/api/devices/claims/:claimId/assign` | PATCH | `backend/src/routes/device.routes.ts` |
| `/api/devices/claims/:claimId/review` | PATCH | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id` | GET | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id` | PATCH | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/verification` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/verification/assign` | PATCH | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/verification/review` | PATCH | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/transfers` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/transfers/accept` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/transfers/confirm` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/transfers/decline` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/transfers/cancel` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/authorizations` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/authorizations/:authorizationId` | DELETE | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/history` | GET | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id` | DELETE | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/evidence/upload-intent` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/evidence/:evidenceId/complete` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/evidence/:evidenceId/rescan` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/evidence` | GET | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/evidence/:evidenceId/custody` | GET | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/evidence/:evidenceId/verify-custody` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/evidence/:evidenceId/export-manifest` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/evidence/:evidenceId/legal-hold` | PATCH | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/evidence/:evidenceId/download` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/:id/disputes` | POST | `backend/src/routes/device.routes.ts` |
| `/api/devices/disputes/:disputeId/evidence` | PATCH | `backend/src/routes/device.routes.ts` |
| `/api/devices/disputes/mine` | GET | `backend/src/routes/device.routes.ts` |
| `/api/devices/disputes/pending` | GET | `backend/src/routes/device.routes.ts` |
| `/api/devices/disputes/:disputeId/review` | PATCH | `backend/src/routes/device.routes.ts` |
| `/api/devices/disputes/:disputeId/resolve` | PATCH | `backend/src/routes/device.routes.ts` |
| `/api/imei/policy` | GET | `backend/src/routes/imei.routes.ts` |
| `/api/imei/policy` | PUT | `backend/src/routes/imei.routes.ts` |
| `/api/imei/:imei/status` | PATCH | `backend/src/routes/imei.routes.ts` |
| `/api/imei/:imei` | GET | `backend/src/routes/imei.routes.ts` |
| `/api/recovery/reports` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/reports/mine` | GET | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/reports/:id` | GET | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/reports/:id/updates` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/reports/:id/recovery` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/reports/:id/confirm-recovery` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/reports/:id/close` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/reports/:id/withdraw` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/admin/reports` | GET | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/admin/reports/:id/evidence` | GET | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/admin/reports/:id/evidence/:evidenceId/download` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/admin/reports/:id/assign` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/admin/reports/:id/request-information` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/admin/reports/:id/escalate` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/admin/reports/:id/reject` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/recovery/admin/reports/:id/close` | POST | `backend/src/routes/recovery.routes.ts` |
| `/api/location/consents` | POST | `backend/src/routes/location.routes.ts` |
| `/api/location/consents` | GET | `backend/src/routes/location.routes.ts` |
| `/api/location/consents/:id/revoke` | POST | `backend/src/routes/location.routes.ts` |
| `/api/location/sessions` | POST | `backend/src/routes/location.routes.ts` |
| `/api/location/sessions/:id` | GET | `backend/src/routes/location.routes.ts` |
| `/api/location/sessions/:id/stop` | POST | `backend/src/routes/location.routes.ts` |
| `/api/location/locations` | POST | `backend/src/routes/location.routes.ts` |
| `/api/location/devices/:deviceId/current` | GET | `backend/src/routes/location.routes.ts` |
| `/api/location/devices/:deviceId/last-known` | GET | `backend/src/routes/location.routes.ts` |
| `/api/location/devices/:deviceId/history` | GET | `backend/src/routes/location.routes.ts` |
| `/api/location/sessions/:id/pause` | POST | `backend/src/routes/location.routes.ts` |
| `/api/location/sessions/:id/resume` | POST | `backend/src/routes/location.routes.ts` |
| `/api/location/providers/status` | GET | `backend/src/routes/location.routes.ts` |
| `/api/location/admin/records/:id/legal-hold` | PATCH | `backend/src/routes/location.routes.ts` |
| `/api/location/admin/audit` | GET | `backend/src/routes/location.routes.ts` |
| `/api/business/dashboard` | GET | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/usage` | GET | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/inspections` | POST | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/inspections` | GET | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/inspections/:inspectionId` | GET | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/inspections/:inspectionId/verify` | POST | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/inspections/:inspectionId/complete` | POST | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/reports` | GET | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/inspections/:inspectionId/reports` | POST | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/reports/:reportId` | GET | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/reports/:reportId/download` | GET | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/cases` | GET | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/cases/:caseId` | PATCH | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/branches` | GET | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/branches` | POST | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/branches/:branchId` | PATCH | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/commercial/entitlement` | GET | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/admin/organization-mappings` | GET | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/admin/organization-mappings` | POST | `backend/src/routes/business-inspection.routes.ts` |
| `/api/business/admin/organization-mappings/:mappingId/status` | PATCH | `backend/src/routes/business-inspection.routes.ts` |
| `/api/repairer/branches` | GET | `backend/src/routes/repairer.routes.ts` |
| `/api/repairer/branches` | POST | `backend/src/routes/repairer.routes.ts` |
| `/api/repairer/dashboard` | GET | `backend/src/routes/repairer.routes.ts` |
| `/api/repairer/repair-jobs` | GET | `backend/src/routes/repairer.routes.ts` |
| `/api/repairer/repair-jobs` | POST | `backend/src/routes/repairer.routes.ts` |
| `/api/repairer/repair-jobs/:jobId` | GET | `backend/src/routes/repairer.routes.ts` |
| `/api/repairer/repair-jobs/:jobId/transition` | PATCH | `backend/src/routes/repairer.routes.ts` |
| `/api/repairer/repair-jobs/:jobId/device-check` | POST | `backend/src/routes/repairer.routes.ts` |
| `/api/repairer/repair-jobs/:jobId/diagnosis` | POST | `backend/src/routes/repairer.routes.ts` |
| `/api/repairer/repair-jobs/:jobId/quotations` | POST | `backend/src/routes/repairer.routes.ts` |
| `/api/repairer/repair-jobs/:jobId/quotation-decision` | POST | `backend/src/routes/repairer.routes.ts` |
| `/api/repairer/repair-jobs/:jobId/notes` | POST | `backend/src/routes/repairer.routes.ts` |
| `/api/institutional/scopes` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/dashboard` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/staff` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/staff` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/staff/invitations/mine` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/staff/:memberId/accept` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/staff/:memberId` | PATCH | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/evidence/upload-intent` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/evidence/:evidenceId/complete` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/evidence` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/evidence/:evidenceId/download` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/evidence/health` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/evidence/:evidenceId/rescan` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/verification-evidence` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/partners/:partnerId/review` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/legal-authorities/:authorityId/revoke` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/partners/:partnerId/status` | PATCH | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/agreements` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/agreements/:agreementId/transition` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/agreements/:agreementId/scopes` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/scopes/:grantId/revoke` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/authorizations` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/authorizations/mine` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/disclosures/mine` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/authorizations/:authorizationId/revoke` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/legal-authorities` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/legal-authorities/:authorityId/review` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/requests/drafts` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/partners/:partnerId/requests` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/requests/:requestId/submit` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/requests/:requestId/cancel` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/requests/:requestId/supplement` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/requests` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/requests/:requestId/review` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/requests/:requestId/post-event-review` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/requests/:requestId/execute` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/privacy/requests` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/privacy/requests/:caseId/supplement` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/privacy/requests/:caseId/cancel` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/privacy/requests/mine` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/compliance/cases` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/compliance/cases/:caseId/review` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/compliance/cases/:caseId/resolve` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/security/incidents` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/security/incidents` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/security/incidents/:incidentId` | PATCH | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/providers/seed-catalogue` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/providers` | GET | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/providers/:providerId/onboarding` | PATCH | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/admin/providers/:providerId/approve-production` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/providers/:providerCode/webhooks/:eventType` | POST | `backend/src/routes/institutional.routes.ts` |
| `/api/institutional/audit` | GET | `backend/src/routes/institutional.routes.ts` |

These are declared route handlers under routers actively mounted by `routes/index.ts`. This inventory does not prove successful deployed requests; middleware, data prerequisites and runtime configuration still apply.
