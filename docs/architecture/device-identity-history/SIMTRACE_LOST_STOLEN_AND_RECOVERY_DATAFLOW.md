# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Existing model and route
`LostDeviceReport` (`lost_device_reports`) contains deviceId, reporterId, verifiedOwnerId, classification (`lost`, `suspected_theft`, `confirmed_theft`, `missing`, `compromised`), evidenceIds, active flag, case status, previousDeviceStatus, reviewer assignment/notes, caseUpdates, recoveryUpdates and history. Indexes include unique active report per device.
`recovery.routes.ts` exposes report creation, reporter view, updates, recovery report/confirmation, close/withdraw, admin review, evidence download, assignment, request information, escalation, rejection and closure.

## Lifecycle
```mermaid
stateDiagram-v2
 [*] --> ACTIVE
 ACTIVE --> UNDER_REVIEW
 UNDER_REVIEW --> ESCALATED
 ACTIVE --> RECOVERY_REPORTED
 UNDER_REVIEW --> RECOVERY_REPORTED
 RECOVERY_REPORTED --> AWAITING_OWNER_CONFIRMATION
 AWAITING_OWNER_CONFIRMATION --> RECOVERED_CONFIRMED
 RECOVERED_CONFIRMED --> CLOSED
 UNDER_REVIEW --> REJECTED
 ACTIVE --> WITHDRAWN
 ESCALATED --> UNDER_REVIEW
 CLOSED --> [*]
```
This is a simplified representation of enum states, not proof every transition is allowed from every state.

## Critical behavior
- The reporting flow requires an authenticated verified owner relationship (source-level behavior).
- It records evidence, status changes, audit and notification activity.
- Device status becomes an internal SIMTRACE lost/recovery state and access may be revoked/restricted.
- It does not remotely control the handset.
- Historical report and case updates must survive recovery, rejection, withdrawal and closure.
- A false or disputed report must be explicitly adjudicated; no silent deletion or status-only reversal.

## Inspection result gap
Current business inspection classification primarily reads `Device.status`, `ownershipVerificationStatus`, `securityHold`, `locked` and `activeDisputeId`. The model contains a LostDeviceReport with rich chronology, but the inspection result contract does not establish that it returns full report chronology, first incident timestamp, review status or correction history. This is a P0 gap: the inspection must reference the incident record and produce a minimal privacy-safe outcome, not disclose reporter identity or sensitive evidence.

## Required controls
- Duplicate active report protection and safe idempotent retries.
- Distinguish allegation from reviewer-confirmed finding.
- Preserve original classification and subsequent reviewer decision.
- Restrict exact last-known location to owner/recovery roles; repairer must never receive it.
- Notify authorized reviewers using existing notification infrastructure.
- Test report-to-inspection visibility and recovery-with-history-retained.
