# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## P0 — Identity/history integrity
| Item | Existing | Gap / solution | Files likely affected | Tests | Complexity |
|---|---|---|---|---|---|
| Canonical identity observation | HMAC service + typed IMEI/serial intake | typed multi-ID observation model with provenance, HMAC key version | identifier service, Device, RepairJob, business inspection | format, collision, key rotation | L |
| Device history aggregation | scattered source histories | role-filtered server aggregation with source coverage and cursor | new history service/route, existing models | source mapping, partial failure, tenant privacy | XL |
| Incident in inspection | status-based result | join active/historical LostDeviceReport chronology and expose safe state | business inspection service/model | report→check, recovered history | L |
| RepairJob-to-Device link | optional inspection snapshot only | optional canonical deviceId + encounter provenance | RepairJob, repairer routes | matched/unmatched, duplicate | M |
| Warning acknowledgment | not fully established as durable receipt | immutable actor/time/result/version decision | RepairJob or inspection event | acknowledgment audit | M |
| Evidence/job association | device evidence requires deviceId | secure job/case association for unmatched devices | evidence model/service | access, later link, custody | L |
| Role-based timeline | no unified view | role-specific projection and branch filtering | history service | cross-tenant, PII/location leakage | XL |
| Scanner UX | manual entry only | camera QR/barcode + OCR candidate + manual fallback | repairer UI, scanner module | permission, OCR, fallback | L |

## P1 — Operations and intelligence
- Repeat sightings and cross-encounter correlation (organization-scoped first; investigator-only cross-org).
- Identifier conflict workflow and reviewer disposition.
- Provider adapters only after contracts, credentials, data protection and legal authority.
- Repairer reports with exact source/coverage and staff acknowledgment metrics.
- Incident evidence escalation integrated with existing evidence/custody.
- Customer-originated quotation approval with verifiable channel, quote version, timestamp and consent.
- Branch-scope hardening and empty-branch policy review.

## P2 — Advanced capabilities
- OEM diagnostic integrations.
- Authorized carrier identity responses.
- Supported device attestation.
- Investigator graph/relationship exploration with explainable source evidence.
- Advanced analytics and additional workshop features.

## Per-item implementation controls
Every change needs migration plan, rollback, compatibility for existing records, least-privilege review, idempotency, audit, tests and staged release. Do not activate external integration based on package dependency or provider catalogue alone.
