# SIMTRACE Law Enforcement Foundation Audit

**Audit date:** 2026-11-29  
**Foundation:** `SIMTRACE-P0-DEVICE-IDENTITY-HISTORY-IMPLEMENTATION-20261129.zip`  
**Expected SHA-256:** `414deaf91f74b22ab73ffd0cb95670a5de33ccb7f214327c732abd165ce75729`  
**Verified SHA-256:** `414deaf91f74b22ab73ffd0cb95670a5de33ccb7f214327c732abd165ce75729`  
**Archive integrity:** `unzip -t` passed.  
**Audit type:** Static source and route-registration audit. No database, live API, browser or government-provider connection was used.

## 1. Executive conclusion

SIMTRACE contains a substantial legacy law-enforcement domain, but it is **not an operational, centrally governed national police module** in the active modular backend. The active API registry (`backend/src/routes/index.ts`) mounts authentication, devices, IMEI, recovery, location, notifications, family/personal safety, institutional, business inspection, repairer, commercial and platform integration routes. It does not mount the legacy police hierarchy, police integration, law-enforcement case or police dashboard route files.

The project therefore has useful domain assets but also dangerous legacy semantics that must not be activated unchanged. The correct direction is to preserve and reconcile legacy records, create a new active modular law-enforcement namespace with a hard default-deny adoption gate, and only then add centrally governed capabilities behind that gate.

**Default operational state required:** `AWAITING_GOVERNMENT_ADOPTION`.  
**Current source status:** No verified government authority bootstrap or national activation workflow exists in the active route registry.

## 2. Runtime and route findings

### Active backend entry points

- `backend/src/server.ts` connects MongoDB, optionally connects PostgreSQL, creates the active Express app, starts notification and commercial workers and listens on the configured port.
- `backend/src/app.ts` applies Helmet, CORS, request parsing, sanitization, suspicious-activity detection, structured logging, global API rate limiting and mounts `backend/src/routes/index.ts` at `/api`.
- `backend/src/routes/index.ts` is the authoritative active modular route registry.
- The modular authentication middleware in `backend/src/middleware/auth.middleware.ts` requires a session-backed JWT, checks the persisted session and live account, applies token-version/account-state checks and resolves the current persisted role.

### Law-enforcement route status

The following files exist under `backend/routes/` and related legacy service directories, but are not imported by `backend/src/routes/index.ts`:

- `backend/routes/lawEnforcement.ts`
- `backend/routes/law-enforcement-cases.ts`
- `backend/routes/lawEnforcementDashboard.ts`
- `backend/routes/policeHierarchy.ts`
- `backend/routes/policeIntegration.ts`
- `backend/services/lawEnforcement.ts`
- `backend/services/policeHierarchy.ts`
- `backend/services/policeIntegration.ts`
- `backend/services/lawEnforcementDashboard.ts`
- `backend/services/infrastructure/globalLawEnforcement.ts`
- `backend/legacy/**` counterparts

These are classified as **legacy/unmounted**, not active APIs. Do not mount them unchanged.

### Generic application workflow

`backend/src/routes/application-workflow.routes.ts` contains a generic organization-scoped `/law-enforcement-cases` path, but it is not imported by the active route registry inspected in this audit. Its organization-scoped generic repository is not a substitute for national police command, officer assignment or legal authority.

## 3. Existing law-enforcement data structures

`backend/models/LawEnforcement.ts` defines legacy structures including:

- `LawEnforcementCase`
- `LawEnforcementAgency`
- `PoliceStation`
- `PoliceRole`
- `PoliceHierarchy`
- `LawEnforcementDashboard`
- `MissingPersonRule`
- `PoliceUserAssignment`
- `RecoveryWorkflow`
- `NationwideAlert`
- `CooperationAlert`
- `SeniorConfirmation`
- `PoliceReport`
- `CourtCase`
- `InterpolCase`
- `CaseTransfer`

The schemas are generally permissive (`strict: false` in several structural models), contain weakly typed hierarchy/agency references, and do not consistently encode a centrally authorized parent chain, station jurisdiction, immutable assignment version, effective/revoked authority or a formal government adoption record.

The legacy `LawEnforcementCase` embeds notes, evidence and custody-like arrays. This must not become a second evidence vault or replace the P0 `DeviceEvidence` and `EvidenceCustodyEvent` system.

The legacy `PoliceReport` is a separate police-facing report record. The new implementation must link it to the existing canonical `LostDeviceReport` and `Device`, preserve legacy references, and avoid creating a conflicting second citizen incident registry.

## 4. Critical legacy service and route risks

### Hierarchy and assignments

`backend/services/policeHierarchy.ts`:

- `createHierarchyUnit` creates a hierarchy record directly from supplied data without enforcing a central-authority parent or permitted parent-child transition.
- `assignUserToHierarchy` creates an active assignment from supplied user, role and unit IDs; the service itself does not demonstrate a central appointment chain or maker-checker approval.
- `checkPermission` selects an active assignment by user only, populates a role and evaluates a role permission. It does not establish a unique current assignment, validity window, station scope, command ancestry, case assignment or jurisdiction.
- `getUserAssignments` returns active assignments but the shown service does not apply effective-date/expiry filtering.
- Audit logging adds an `immutable` property to a legacy audit record, but this alone does not establish append-only storage, tamper evidence or write-protected retention.

### Police reports and nationwide alerts

`backend/services/policeIntegration.ts`:

- `createPoliceReport` creates a PoliceReport and directly updates the Device status to `stolen` before a distinct review/adjudication process is shown.
- `confirmPoliceReport` creates a nationwide alert and recovery workflow, then emits the alert to every active station.
- `createNationwideAlert` loads all active stations and stores/notifies every one of them.
- `getPoliceReport` populates device IMEI, owner name/email/phone, station and officer details without demonstrating caller-specific authorization in the service.
- `getPoliceReportsByStation` populates user name/email and device details; the route must enforce station/command scope, which is not demonstrated by the generic service.
- `getPoliceReportsByDevice` returns reports by device ID without a command or case scope in the service.
- `addEvidenceToReport` stores URL-like evidence entries in an embedded report array rather than consistently using P0 private evidence storage and custody.

These semantics are unsafe for national activation and must be replaced or wrapped by the new governed service layer. Do not execute these functions against live citizen data.

### Route-level authorization

Legacy police route files contain authenticated endpoints with inconsistent or absent per-route role, station, command, case and object-level checks. Some hierarchy, missing-person, station, report and alert routes rely on generic authentication or a broad `requireAdmin` check. They accept station, device and case IDs from request parameters/body; the new APIs must resolve scope from persisted officer assignments and central hierarchy, never trust these values as authority.

## 5. Missing-person and location foundations

The legacy hierarchy service includes missing-person rules and age/threshold logic. The route inventory exposes rule creation/update under generic admin checks and a missing-person check endpoint. The legacy rule model stores generic criteria rather than a fully versioned, legally approved jurisdiction policy with source, effective date, review date and approval evidence.

A static inspection of the legacy helper shows a fallback threshold and declaration behavior that is not suitable as a legal policy engine. No waiting period or tracking authority should be inferred from this code. Do not carry a generic 24-hour default into the new implementation.

The active modular backend already has:

- `backend/src/models/location.model.ts`
- `backend/src/routes/location.routes.ts`
- consent/session-based location services and access controls
- location privacy and access-audit infrastructure
- family safety and personal safety route modules

These are reusable foundations, but they do not prove the existence of a law-enforcement legal-authority workflow or any universal remote-location capability. The new module must not bypass consent or use location records without an independently approved legal basis and explicit time-bounded authorization.

## 6. Canonical device, incident and evidence foundations

The active P0 system provides:

- Canonical `Device` model: `backend/src/models/device.model.ts`
- `LostDeviceReport`: `backend/src/models/lostDeviceReport.model.ts`
- `DeviceEvidence`: `backend/src/models/deviceEvidence.model.ts`
- `EvidenceCustodyEvent`: `backend/src/models/evidenceCustodyEvent.model.ts`
- Device identifier observations and secure identifier services
- P0 repair-job canonical linkage and device-history aggregation
- Device dispute and ownership claim structures

`LostDeviceReport` distinguishes classifications (`lost`, `suspected_theft`, `confirmed_theft`, `missing`, `compromised`) and lifecycle states including active, under review, recovery, recovered, closed, withdrawn, rejected and escalated. This is the citizen incident source that police investigations must reference rather than duplicate.

The P0 evidence architecture stores private evidence metadata, file digest, malware scan state, custody sequence/hash and legal-hold information. Law-enforcement access should be a permissioned access layer over these records, not a new vault.

## 7. Authentication and account model

The modular authentication middleware resolves the live persisted account and persisted session; this is reusable. The legacy user schema includes a `law_enforcement` role value, but that alone is not proof of an approved officer identity or a valid station assignment. The active auth controller's registration method is explicitly unavailable in the inspected source. No public self-enrolment should be added for police roles.

Future police authorization must be based on a separate verified officer assignment and central hierarchy, not merely `User.role === 'law_enforcement'`.

## 8. Frontend findings

Relevant legacy UI files include:

- `app/law-enforcement/page.tsx`
- `app/law-enforcement/cases/page.tsx`
- `app/law-enforcement-compliance/page.tsx`
- `app/police/dashboard/page.tsx`

The law-enforcement portal is partner-programme oriented. It attempts to load `/api/partner/me` and submit bulk IMEI checks to `/api/partner/imei/bulk`, and if partner status is active it exposes a bulk check UI. This is not a centrally governed police workstation and its API paths are not present in the active modular route registry inspected.

The police dashboard calls `/api/police/dashboard/stats` and `/api/police/reports/recent`; its own source comment states these endpoints do not have matching routes. It falls back to a hardcoded station label (`Nairobi Central`) and zero-valued metrics. These are prototype behaviors, not operational dashboard data.

The cases page calls `/api/law-enforcement-cases`, which is not mounted in the active route registry. The existing pages must be clearly disabled/retired or replaced by an adoption-pending experience before any law-enforcement UI is represented as operational.

## 9. Duplicate structures to avoid

Do not introduce new versions of:

- Device or IMEI registry.
- Citizen lost/stolen report registry.
- Device ownership history.
- Evidence vault or custody ledger.
- Location store or tracking provider.
- Notification outbox.
- General account/session authentication.
- Generic audit infrastructure.

Distinct government-domain records are appropriate for central authority adoption, hierarchy, station provisioning, officer assignments, law-enforcement case linkage, legal disclosure requests and inter-agency approvals, provided they reference the existing canonical records.

## 10. Required architecture direction

1. Keep legacy police route files unmounted and treat their data as legacy records requiring reconciliation.
2. Add a new modular `/api/law-enforcement` namespace under `backend/src/routes`.
3. Make the module disabled by default with status `AWAITING_GOVERNMENT_ADOPTION`.
4. No station/officer self-registration or operational access while disabled.
5. Provision the first national authority only through a controlled out-of-band, dual-control process backed by verified adoption evidence.
6. Build a configurable central hierarchy with immutable effective-dated officer assignments.
7. Make every privileged endpoint resolve active assignment, hierarchy ancestry, case scope, purpose and legal authority server-side.
8. Use canonical Device/LostDeviceReport and P0 evidence/location infrastructure.
9. Separate audit metadata visibility from access to case contents, personal data, evidence and location.
10. Fail closed for unknown legal policy, missing authority, unavailable provider or incomplete source.

## 11. Prioritized gap register

### P0 — Required before any law-enforcement activation

- Disabled-by-default module and adoption status gate.
- Controlled government authority bootstrap and dual approval.
- Central hierarchy and station provisioning with strict parent-child validation.
- Verified officer nominations and immutable assignments.
- Server-side command-scope authorization.
- Case-linked device lookup with pre-case personal-data minimization.
- Police case linkage to canonical Device and LostDeviceReport.
- Append-only officer access audit with tamper-evident integrity.
- Evidence access and legal holds over existing P0 evidence.
- Jurisdiction policy registry; no default waiting period.
- Separate minor/adult missing-person safeguarding workflows.
- No live location execution until lawful authority and provider prerequisites are verified.

### P1 — Operational capability

- Investigation assignments, notes, chronology and escalation.
- Station and command dashboards with real scoped data.
- Authorized sightings and recovery coordination.
- Inter-agency requests and approved disclosures.
- Alert distribution with minimum necessary data.
- Owner case progress and correction/revocation handling.
- Evidence export and court-ready manifests.

### P2 — Scale and advanced oversight

- Bulk station registry import and reconciliation.
- National-scale performance and load testing.
- Officer access anomaly detection and compliance workflows.
- WORM-capable audit archival and independent verification.
- Operational analytics and jurisdiction expansion.

## 12. Verification limits

This audit is based on source inspection and active route registration. It did not run MongoDB, migrations, API integration tests, browser tests, mobile tests, load tests, government identity verification or legal review. No real law-enforcement adoption or provider connection is asserted.
