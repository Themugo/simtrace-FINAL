# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Goal
Provide one backend aggregation contract over existing authoritative records. It is a read model, not a second source of truth and not a frontend fan-out across collections.

## Source mapping
| Timeline domain | Authoritative source | Existing coverage |
|---|---|---|
| Registration/status | Device | Existing |
| Ownership claims/review | DeviceOwnershipClaim + Device verificationRequests | Existing |
| Ownership transfers | Device transfer routes/history | Existing, details require transaction tests |
| Lost/theft | LostDeviceReport | Existing |
| Disputes/holds | DeviceDispute + Device hold fields | Existing |
| Evidence/custody | DeviceEvidence + EvidenceCustodyEvent | Existing |
| Business checks | BusinessInspection | Existing |
| Repair encounters | RepairJob | Existing, canonical Device link incomplete |
| Location | Location models | Restricted; never ordinary repairer history |
| External carrier/OEM | Provider integration catalogue/records | No verified live device identity source |

## Proposed read API
`GET /api/devices/:deviceId/history?cursor=...&limit=...&view=...`
- `view` is derived from authenticated role/organization membership; clients cannot self-assert a privileged view.
- Return `events[]`, `sourceCoverage[]`, `nextCursor`, `generatedAt`, `scope`.
- Each event includes eventId, type, sourceSystem, sourceRecordId, actorClass (not private actor identity for repairers), organization/branch where allowed, occurredAt, receivedAt, verificationState, evidence refs permitted to caller, confidence/match semantics, visibility and supersedes/corrects references.
- Include a stable `asOf` timestamp and explicit source coverage. A failed source must appear as unavailable/partial, not silently disappear.
- Use server-side pagination and role-specific projection. Do not return owner PII, precise location or unrelated customer information to repairers.

## Event ordering and corrections
Sort by `occurredAt` with `receivedAt` tie-breaker, but display both if materially different. A client-provided occurrence timestamp is not trusted as server receipt time. Corrections append a superseding event; no destructive rewrite.

## Proposed event types
Use the prompt's event vocabulary, but map to source records first: DEVICE_REGISTERED, IDENTIFIER_CAPTURED, OWNERSHIP_VERIFICATION_SUBMITTED/VERIFIED/REVOKED, OWNERSHIP_TRANSFER_*, LOST_REPORT_SUBMITTED, THEFT_REPORT_SUBMITTED, INCIDENT_REVIEWED/CONFIRMED/REJECTED, DEVICE_RECOVERED, DEVICE_DISPUTED, SECURITY_HOLD_*, DEVICE_INSPECTED, REPAIR_INTAKE_RECORDED, DEVICE_SIGHTING_RECORDED, IDENTIFIER_MISMATCH_OBSERVED, POSSIBLE_IDENTITY_CHANGE, EVIDENCE_SUBMITTED/INTEGRITY_VERIFIED, CASE_ESCALATED, REPAIR_COMPLETED, DEVICE_RELEASED.

## Partial-failure semantics
If an aggregation source fails, response must mark `complete:false` and include the failed source and safe retry guidance. Never label partial history as complete. A no-match is not evidence that no event exists outside SIMTRACE.
