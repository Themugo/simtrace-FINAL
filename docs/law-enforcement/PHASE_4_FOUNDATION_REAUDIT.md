# Phase 4 Foundation Re-audit

## Verified foundation
The Phase 3 ZIP checksum was verified as `25a81f522166f90a15ee213952bee3dbb5ed4820213af855ebac13c4f4658303`; ZIP integrity passed (2,082 entries).

## Active runtime
- Backend router registry: `backend/src/routes/index.ts` mounts `law-enforcement.routes.ts` at `/law-enforcement`.
- Legacy `backend/routes/law-enforcement-cases.ts` is not mounted.
- Frontend adoption-pending law-enforcement pages are retained.
- Existing canonical device model: `backend/src/models/device.model.ts`.
- Existing identifier service: `backend/src/services/deviceIdentifier.service.ts`.
- Existing report source: `LostDeviceReport`.
- Existing chronology service: `deviceHistory.service.ts`.
- Existing evidence source and custody fields: `DeviceEvidence` and `EvidenceCustodyEvent` ecosystem.
- Existing officer authorization: `resolveOfficerActor` in `officer-governance.service.ts`.

## Critical finding corrected
The generic investigator history role previously shared broad non-organization-scoped queries with reviewer/super-admin paths. That could expose business inspections, repair encounters, identifier observations and evidence metadata to an investigator without case-specific authorization. The investigator projection now excludes those source families and ownership history. Police case chronology is separately case-scoped and returns only selected source metadata.

## Existing gaps
- Existing chronology is intentionally incomplete (transfer and sighting sources are not projected).
- Device model stores a legacy plaintext IMEI field for compatibility; Phase 4 lookup uses HMAC digest and does not return the raw field.
- Serial-number HMAC lookup is not established in the current canonical device schema/service and is not enabled.
- The existing adoption service explicitly returns `operationalAccessEnabled: false`, even when an authority record is ACTIVE.
- The Phase 3 baseline previously lacked installed dependencies and full DB/API/browser certification.

## Phase 4 implementation
Added case/event models, purpose-bound IMEI lookup, transactional case creation and state transitions, verified-officer case assignment, scoped case reads, case chronology, additive index migration and disabled-by-default operational API gate.
