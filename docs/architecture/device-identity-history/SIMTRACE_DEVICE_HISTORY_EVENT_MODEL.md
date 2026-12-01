# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Design decision
Do not create a parallel mutable event-sourcing database. First reuse existing authoritative histories (`Device.ownershipHistory`, verification requests, `LostDeviceReport.history`, `DeviceDispute`, `EvidenceCustodyEvent`, `BusinessInspection`, `RepairJob.events`, AuditLog). Introduce a normalized immutable event envelope only as an additive projection or durable event only when source records lack required history.

## Event envelope
```typescript
type DeviceHistoryEvent = {
  eventId: string;
  deviceId: string;
  eventType: string;
  sourceSystem: string;
  sourceRecordId: string;
  actor: { id?: string; class: string; role?: string };
  organizationId?: string;
  branchId?: string;
  occurredAt: string;
  receivedAt: string;
  verificationState: "unverified"|"pending"|"verified"|"rejected"|"corrected"|"unknown";
  evidenceRefs: string[];
  confidence?: { level: "low"|"medium"|"high"; basis: string };
  visibility: "owner"|"buyer_receipt"|"repairer_org"|"reviewer"|"investigator"|"super_admin";
  supersedesEventId?: string;
  correctionOfEventId?: string;
  sourceVersion?: string;
};
```

## Mapping rules
- Existing event remains authoritative; envelope references source ID.
- `sourceRecordId` is mandatory to prevent orphaned projections.
- Repairer-visible actor is normally role/class or pseudonymous workshop staff, not private owner identity.
- Precise location is excluded from repairer and buyer history.
- No automated confidence inference from a graph edge or weak fingerprint.
- If the source record is corrected, append correction/supersession; never edit a previously issued receipt snapshot.
- Event projection is idempotent by `(sourceSystem, sourceRecordId, eventType, sourceVersion)`.

## Suggested indexes
`{deviceId:1, occurredAt:-1, _id:-1}`, `{sourceSystem:1, sourceRecordId:1, eventType:1}` unique for projection idempotency, `{organizationId:1, branchId:1, occurredAt:-1}` for authorized tenant views. Review index cost before deployment.
