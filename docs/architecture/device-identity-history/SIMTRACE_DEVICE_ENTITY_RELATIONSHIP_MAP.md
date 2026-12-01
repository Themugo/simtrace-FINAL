# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Canonical existing entities
```mermaid
erDiagram
  USER ||--o{ DEVICE : owns
  DEVICE ||--o{ DEVICE_OWNERSHIP_CLAIM : claimed_by_identifier
  DEVICE ||--o{ DEVICE_DISPUTE : disputed
  DEVICE ||--o{ LOST_DEVICE_REPORT : incident
  DEVICE ||--o{ DEVICE_EVIDENCE : supported_by
  DEVICE_EVIDENCE ||--o{ EVIDENCE_CUSTODY_EVENT : custody
  DEVICE ||--o{ BUSINESS_INSPECTION : matched_device
  INSTITUTIONAL_PARTNER ||--o{ INSTITUTIONAL_MEMBER : has_members
  INSTITUTIONAL_PARTNER ||--o{ INSTITUTIONAL_BRANCH : has_branches
  INSTITUTIONAL_PARTNER ||--o{ BUSINESS_INSPECTION : performs
  INSTITUTIONAL_PARTNER ||--o{ REPAIR_JOB : operates
  INSTITUTIONAL_BRANCH ||--o{ REPAIR_JOB : receives
  REPAIR_JOB }o--o| BUSINESS_INSPECTION : verification_snapshot
  DEVICE ||--o{ LOCATION_RECORD : location_scope
  DEVICE ||--o{ TRACKING_SESSION : tracked_under_consent
  USER ||--o{ DEVICE_OWNERSHIP_CLAIM : submits
```
`DEVICE` is the canonical existing record (`Device`, collection `devices`). Existing linked records use Mongoose ObjectId references; some actor IDs are stored as strings, so cross-model actor identity normalization must be handled carefully.

## Entity details and verified relationships
| Entity/model | Important fields/relationships | Current role |
|---|---|---|
| `Device` | owner, status, ownershipVerificationStatus, verificationRequests, ownershipHistory, securityHold, locked, activeDisputeId, deviceKey/fingerprint fields | Canonical SIMTRACE device record |
| `DeviceOwnershipClaim` | claimantId, imeiHash, identifierLast4, optional deviceId, method, evidenceIds, status, conflictFlag | Claim before/alongside device association |
| `DeviceDispute` | deviceId, reporterId, reason, evidenceIds, active, status, reviewer fields | Dispute/hold workflow |
| `LostDeviceReport` | deviceId, reporterId, verifiedOwnerId, classification, evidenceIds, status, active, case updates/history | Lost/theft incident and recovery chronology |
| `DeviceEvidence` | deviceId, submittedBy, evidenceType, storage key, sha256, status, malware scan, custody head, sourceMethod, legalHold | Private evidence object |
| `EvidenceCustodyEvent` | evidenceId, deviceId, sequence, actor, action, authorizationBasis, event hashes | Append-only custody ledger |
| `BusinessInspection` | organizationId, branchId, createdBy, imeiHash, matchedDeviceId, verification snapshot | Dated business check |
| `BusinessInspectionCase` | organizationId, inspectionId, case type/status/notes | Business-side review case |
| `RepairJob` | organizationId, branchId, customer, device metadata, masked IMEI/serial hash, deviceVerification snapshot, consent, custody, events | Workshop workflow |
| `InstitutionalPartner/Member/Branch` | org membership, role, permissions, branchIds, verification | Tenant and branch governance |
| Location models | explicit consent, purpose, scopes, expiry, encrypted coordinates, access audit | Restricted owner-authorized location data |

## Key relationship deficiencies
- `RepairJob` has a `deviceVerification.inspectionId` reference and snapshot but the schema does not show a canonical `deviceId` reference or durable many-to-one encounter link to `Device`.
- `BusinessInspection.matchedDeviceId` is optional and the check is keyed by hashed IMEI. Serial-only repair jobs cannot use the current same verification route.
- Ownership history is embedded in `Device`; transfer details should be inspected at service/route level and normalized into timeline projections without creating a second owner registry.
- `LostDeviceReport` supports one active report per device through a partial unique index. Historical reports remain records; lifecycle semantics need tests around rejected/withdrawn/reopened reports.
- Evidence records currently require a `deviceId`; repair evidence for a job that has no matched Device needs a safe linkage strategy (case/job association or a controlled pending-device state) rather than inventing a fake device.
- Location data must remain outside repairer projections.

## Proposed additive model relationships
Use existing Device as anchor. Add an encounter relation only after compatibility review:
- `RepairJob.deviceId` optional ObjectId ref `Device` (null while unmatched); do not fabricate identity from model/brand.
- `RepairJob.identifierObservations[]` or a separate immutable observation collection, each with type, normalized/HMAC reference, masked display, provenance, operator, capturedAt, receivedAt, validation and source.
- Canonical history is a read projection over authoritative records, not a new mutable device registry.
- Add explicit repair encounter event records only if existing `RepairJob.events` cannot safely meet append-only provenance requirements; first prove gap and avoid duplicating events.
