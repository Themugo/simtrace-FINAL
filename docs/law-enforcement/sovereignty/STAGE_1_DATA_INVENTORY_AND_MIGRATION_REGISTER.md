# Stage 1 Data Inventory and Migration Register

This is a source-level inventory based on the Stage 0/Phase 4 repository. It does not assert production collection counts; no production database credentials or police records were available.

| Domain/model | Current source-level persistence | Sensitivity | Target | Current migration status |
|---|---|---|---|---|
| GovernmentAdoption | Mongoose default connection | Institutional governance | Authority DB | Not migrated |
| GovernanceEvent | Mongoose default connection | Institutional audit | Authority DB / authority archive | Not migrated |
| GovernanceUnit | Mongoose default connection | Station/command records | Authority DB | Not migrated |
| GovernmentOfficerIdentity | Mongoose default connection | Highly sensitive personnel | Authority DB, encrypted fields | Not migrated |
| OfficerInvitation | Mongoose default connection | Authentication secret digest | Authority DB | Not migrated |
| GovernmentOfficerAppointment | Mongoose default connection | Personnel | Authority DB | Not migrated |
| GovernmentOfficerAssignment | Mongoose default connection | Personnel/command | Authority DB | Not migrated |
| OfficerSupervisorRelationship | Mongoose default connection | Personnel/command | Authority DB | Not migrated |
| OfficerRoleGrant | Mongoose default connection | Security authorization | Authority DB | Not migrated |
| PoliceInvestigationCase | Mongoose default connection | Highly sensitive case | Authority DB | Not migrated |
| PoliceInvestigationEvent | Mongoose default connection | Highly sensitive audit | Authority DB | Not migrated |
| DeviceEvidence | Mongoose default connection | Evidence metadata | Authority DB | Not migrated |
| EvidenceCustodyEvent | Mongoose default connection | Evidence custody/audit | Authority DB | Not migrated |
| Device / LostDeviceReport | Existing SIMTRACE canonical domains | Device/owner/incident | Remain canonical; approved integration required | Boundary unresolved |
| NotificationOutbox | Shared existing outbox | Potentially sensitive content | Authority-local institutional outbox | Not migrated |
| Provider logs/metrics | Existing application telemetry | Must be non-content | Provider control plane | Requires full instrumentation audit |

## Critical cross-domain dependency
Phase 4 cases reference `LostDeviceReport` and canonical `Device` using Mongo ObjectIds. These references cannot be moved blindly into a separate database and expected to populate across connections. The authority and SIMTRACE must approve an explicit reference/integration contract. Options include stable opaque references with server-side authority-controlled lookups, or authority-owned replicated minimum facts with provenance and freshness controls. Do not copy whole owner/device records.

## Collection counts
Not available. They must be obtained only from an authorized source database in the institution's migration environment. Never invent counts.

## Migration status vocabulary
- `DISCOVERED`: source model/service found.
- `MAPPING_REQUIRED`: source-to-target relationship needs approval.
- `READY_FOR_REHEARSAL`: mapping, schema and test fixtures approved.
- `REHEARSAL_PASSED`: synthetic/non-production migration and reconciliation passed.
- `AUTHORITY_APPROVED`: written authority cutover approval received.
- `CUTOVER_COMPLETE`: executed and accepted in authority environment.

All listed rows are currently `DISCOVERED` or `MAPPING_REQUIRED`; none are `CUTOVER_COMPLETE`.
