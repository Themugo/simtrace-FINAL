# SIMTRACE Phase 4 — Lost-Device Reporting and Recovery

**Decision: IMPLEMENTED IN SOURCE — NOT RUNTIME-VERIFIED / NOT CERTIFIED**  
**Baseline:** Phase 3 full updated project  
**Date:** 2026-11-27

## Scope implemented

Phase 4 adds an owner-authorized lost-device report and recovery case lifecycle to the existing modular Express API and current React application.

### Owner reporting

- `POST /api/recovery/reports` accepts a report only from the authenticated current verified device owner.
- The service rejects unverified ownership, active disputes, security holds, pending transfers and device states other than `active` or `recovered`.
- Active report uniqueness is enforced by a partial unique MongoDB index on `{ deviceId, active }` for `active: true`.
- Device status is changed to the internal SIMTRACE `lost` state and the legacy `locked` flag is set.
- Active delegated manager grants are revoked. They are deliberately not automatically restored after recovery or withdrawal.
- The report retains the device's prior state for controlled withdrawal/rejection resolution.
- The API explicitly reports that remote lock, remote location and remote wipe are unavailable without a real provider.

### Case and recovery lifecycle

- Owner case listing and detail APIs.
- Optional last-known time and general-area location label; location is `select: false` and is only included in the verified owner's detail response. Precise coordinates are not accepted by this Phase 4 API.
- Recovery updates with possession classification.
- Third-party possession creates a Phase 3 device dispute, applies a security hold and escalates the recovery case.
- Owner confirmation requires current verified ownership and password reauthentication against the persisted account.
- Confirmed recovery changes internal device status to `recovered`.
- Owner closes the case after confirmation.
- Owner may withdraw an eligible report. The prior device status is restored only if no independent dispute/security hold remains.
- Reviewer queue, case assignment, additional-information request, escalation, rejection and administrative closure.
- Assigned reviewers and administrators can retrieve case evidence metadata and request a 60-second private signed download; download authorization is audited and requires clean, available evidence.
- Law-enforcement reviewers see only cases assigned to them; administrators can review all cases. Only eligible persisted reviewer accounts may be assigned.

### Legacy path retirement

- The old `/report` page now redirects to the Phase 4 owner-authorized workspace.
- The legacy `/api/imei/report-stolen` handler is disabled with HTTP 410; its previous `upsert: true` behavior could blacklist an arbitrary IMEI without verified ownership. The API client no longer exposes that legacy helper.

### Notifications and audit

- In-app notifications use the existing Notification model.
- Report creation, case viewing, recovery updates, owner confirmation, closure, withdrawal and reviewer actions create AuditLog records.
- Sensitive location coordinates and evidence contents are excluded from ordinary notifications and the reviewer queue.

### User interface

- `/recovery`: verified owner reporting, case list, recovery update, third-party/unclear possession classification, password reauthentication and case closure.
- `/admin/recovery`: reviewer queue and review actions.
- Navigation recovery and admin menus now point to the Phase 4 workflows.

## API summary

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/recovery/reports` | Submit owner-authorized lost-device report |
| GET | `/api/recovery/reports/mine` | List own cases |
| GET | `/api/recovery/reports/:id` | Read own case (includes optional location for owner) |
| POST | `/api/recovery/reports/:id/recovery` | Submit recovery update |
| POST | `/api/recovery/reports/:id/confirm-recovery` | Password-reauthenticated owner confirmation |
| POST | `/api/recovery/reports/:id/close` | Close owner-confirmed recovery |
| POST | `/api/recovery/reports/:id/withdraw` | Withdraw eligible report |
| GET | `/api/recovery/admin/reports` | Restricted reviewer queue |
| GET | `/api/recovery/admin/reports/:id/evidence` | Read permitted case evidence metadata |
| POST | `/api/recovery/admin/reports/:id/evidence/:evidenceId/download` | Request a short-lived private evidence download |
| POST | `/api/recovery/admin/reports/:id/assign` | Assign reviewer |
| POST | `/api/recovery/admin/reports/:id/request-information` | Request additional information |
| POST | `/api/recovery/admin/reports/:id/escalate` | Escalate case |
| POST | `/api/recovery/admin/reports/:id/reject` | Reject report with reason |
| POST | `/api/recovery/admin/reports/:id/close` | Reviewer closure with reason |

## Data and migration

- New collection: `lost_device_reports`.
- Model: `backend/src/models/lostDeviceReport.model.ts`.
- Index migration: `backend/scripts/migrate-phase4-lost-device-reports.ts`.
- Run only after configuring the target MongoDB URI:
  `npx tsx backend/scripts/migrate-phase4-lost-device-reports.ts`
- The migration refuses to create the unique active-case index if it finds multiple active cases for a device.

## Known limitations

1. This is an application-level case workflow; multi-document writes are not transactionally atomic in all deployments. Use a replica set and add transaction-backed integration verification before production.
2. There is no provider-backed remote handset lock, location or wipe integration. The UI and API say so explicitly.
3. Phase 3 private evidence storage and malware scanning providers remain unconfigured and fail closed. Phase 4 accepts only evidence records that are already `available` and malware-scanned `clean`; the Phase 4 UI does not fabricate uploads.
4. The location field is access-controlled with Mongoose `select: false`, but the Phase 4 API accepts only a general-area label, not latitude/longitude. Configure database encryption and a field-encryption key strategy before collecting precise location in a future integration.
5. Password reauthentication is required for owner recovery confirmation. MFA step-up is not yet integrated into this endpoint.
6. Reviewer decisions and audit records are persisted, but database-enforced immutable audit storage is not configured.
7. No police, carrier, manufacturer, MDM or recovery-network integration is claimed.

## Verification status

Source-level implementation and syntax checks are reported separately in `PHASE-4-TEST-REPORT.md`. Runtime, database, browser, production and external provider certification remain outstanding unless explicitly recorded as executed.
