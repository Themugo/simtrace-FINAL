# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Screen specification catalogue
| Screen | Required content/actions | API/data dependencies | Critical states |
|---|---|---|---|
| Overview | job KPIs, due/overdue, checks, tasks, branch context | `/repairer/dashboard` + future authorized check metrics | empty/loading/error/partial |
| Scan/Identify | camera barcode/QR, OCR candidate, manual entry, provenance, confirm | new scanner UI; existing business inspection/device identifier services | permission denied, unsupported, poor light, invalid, offline |
| Manual entry | IMEI1/2, serial/EID/MEID where supported, type-specific validation | identifier contract | duplicate/conflict/invalid |
| Device profile | masked identity, make/model, source coverage, current safe state | canonical device/history API | unmatched/ambiguous |
| History timeline | events, verification, dates, source, correction | history aggregation | partial source unavailable |
| Adverse inspection | neutral warning, source, as-of time, action choices | BusinessInspection + incident projection | lost/stolen/disputed/recovered |
| Buyer evidence | purchase time, proof, statement, review request | DeviceEvidence + claim/dispute | upload pending/rejected |
| Repair intake | customer consent, condition, accessories, fault, identity link | RepairJob POST + inspection | check not completed |
| Incident/sighting | factual observation, evidence, event time | proposed sighting workflow + existing evidence | review required |
| Evidence management | upload, status, custody, permitted download | DeviceEvidence APIs | quarantine/scan/hold |
| Job detail | status, events, customer-safe/internal notes, custody | RepairJob GET | unauthorized branch |
| Diagnosis | findings, recommendation, technician, time | diagnosis endpoint | draft/completed |
| Quotation/approval | versioned quote, customer decision proof | quotations/decision endpoint | pending/expired/superseded |
| Completion/handover | QC, condition, customer receipt, collection confirmation | transitions and custody | disputed/not ready |
| Reports | counts by period/branch/result and limitations | current reports + proposed repair metrics | partial data |
| Staff/branches | memberships, branch assignments, permissions | institutional/repairer APIs | pending invite/permission denied |

## Wireframe-level composition
```text
[SIMTRACE] [Organization ▼] [Branch ▼] [Alerts] [Profile]
[Navigation]  [Breadcrumb / Page title]                         [Help]
              [Primary action: Scan / New intake]
              [KPI cards: Jobs | Checks | Review needed | Overdue]
              [Tasks requiring action]
              [Recent device encounters + status + source time]
              [Recent repair jobs]
              [Coverage note: internal SIMTRACE records only]
```
Device identity page:
```text
[Masked identifiers] [Capture source] [Last checked: timestamp]
[Result + scope statement] [Acknowledge warning / Request review]
[History timeline: occurred time | received time | source | event]
[Linked repair jobs] [Evidence available to this role]
```
All wireframes are structural specifications, not screenshots or implemented UI.
