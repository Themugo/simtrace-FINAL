# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## End-to-end lifecycle map
```mermaid
flowchart TD
 A[Owner / claimant enters device identifiers] --> B[Normalize + validate + HMAC]
 B --> C{Existing Device match?}
 C -->|No| D[Create claim / pending device registration]
 C -->|Yes| E[Resolve device and ownership conflict]
 D --> F[Evidence upload intent + private storage]
 E --> F
 F --> G[Reviewer decision]
 G -->|Verified| H[Device ownership status/history updated]
 G -->|Rejected / more info| I[Claim remains reviewable with evidence]
 H --> J[Transfer / sale / gift / inheritance workflow]
 H --> K[Lost or suspected theft report]
 K --> L[Device status / security restrictions / notifications]
 L --> M[Reviewer investigation and recovery]
 M --> N[Recovered / closed; incident retained]
 H --> O[Business inspection / repair intake]
 K --> O
 O --> P[Inspection snapshot + repair encounter]
 P --> Q[Repair diagnosis / quotation / approval / repair / QC / handover]
 Q --> R[History projection combines source events]
```

## Registration and ownership
Verified source paths: `device.routes.ts`, `device.model.ts`, `deviceOwnershipClaim.model.ts`, `deviceIdentifier.service.ts`.
- Identifier normalization removes spaces and hyphens.
- `hashDeviceIdentifier` uses HMAC-SHA256 with `DEVICE_IDENTIFIER_HMAC_KEY` (or non-production JWT secret fallback), and fails closed if no sufficiently long key is configured.
- 15-digit IMEI receives Luhn/check-digit validation; 15–17 digit identifier values pass the current helper, so identifier-type-specific rules need formalization.
- Claims are keyed by HMAC and last four digits; ownership evidence methods include purchase receipt, manufacturer, carrier, organization assignment and other.
- Device ownership verification status includes not_submitted, pending_manual_review, verified, rejected, expired.
- Device includes embedded verification requests and ownership history.

## Lost/stolen and recovery
`recovery.routes.ts` and `lostDeviceReport.model.ts` establish reporter and verified-owner identity, incident classification, evidence references, active flag, case/recovery updates, reviewer assignment, history and closure state. The report model has a unique partial index on `{deviceId, active}` where active is true. The recovery flow changes SIMTRACE internal device status and enforces restrictions; it does not remotely lock, locate or wipe a handset.
A recovered/closed case must continue to appear as a historical event. A current `Device.status` alone is insufficient to reconstruct the incident chronology.

## Inspection and repair
`business-inspection.routes.ts` normalizes and HMACs IMEI, resolves `Device` by matching identifier hashes/raw supported value, stores masked identifier and optional matchedDeviceId, then verifies against the device's current status/ownership/hold/dispute fields. The result is a point-in-time internal status projection.
`repairer.routes.ts` creates a `RepairJob`, stores customer/device metadata and consent, masks IMEI and hashes serial, then provides a device-check action that creates/attaches a BusinessInspection. On check failure, intake is not necessarily discarded; UI/source shows failure state separately.
RepairJob lifecycle states cover intake, diagnosis, quotation, approval, repair, QC, completion, collection, hold, dispute and cancellation.

## Notifications and audit
The lost-device route invokes the existing notification service/outbox path for reviewer/recipient alerts. Device, inspection and repair routes also write AuditLog entries. Do not create another notification engine. Verify worker delivery and idempotency in a running environment.

## Critical chronology contract
Use both `occurredAt` (claimed/source time) and `receivedAt` (server receipt time). Never sort exclusively by client-supplied time. Keep the source record authoritative; timeline rows are references/snapshots with correction links. Recovery must supersede current alert state without deleting the original incident.

## Additional sequence: repair encounter
```mermaid
sequenceDiagram
 participant R as Repairer
 participant UI as Repairer SPA
 participant API as Repairer API
 participant BI as Business Inspection
 participant DB as MongoDB
 R->>UI: Capture identifiers + consent
 UI->>API: Create repair job
 API->>DB: Persist job, masked identifiers, consent, intake event
 UI->>API: Request device check
 API->>BI: Create/verify internal inspection
 BI->>DB: Persist inspection + result snapshot
 API->>DB: Attach inspection result to RepairJob
 API-->>UI: Result + source limitation
 UI-->>R: Warning / no adverse record / unavailable
```
