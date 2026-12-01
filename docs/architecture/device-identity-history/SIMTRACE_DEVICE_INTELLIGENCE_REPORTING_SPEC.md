# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Repair-centre reports
Metrics: total checks, checks by date/branch, capture method, failed/incomplete scans, internal adverse matches, provider unavailable, manual reviews, paused encounters, escalations, evidence submissions, repeat sightings within authorized organization scope, repair completion/turnaround and staff warning acknowledgments.
Each metric must define numerator/denominator, time zone, inclusion rules, duplicate/idempotency handling and data source. Do not count draft or failed verification as successful checks.

## Investigator-only intelligence
Repeat sightings, incident-to-sighting chronology, identifier conflict patterns, repeated workshop encounters, possible identity-change observations, connected incidents, cross-organization relationships, case outcomes, recovery and false-report corrections. This must be a distinct authorized workspace with purpose-bound access, reviewer approvals and access audit. Ordinary repairers see only their own organization/branch encounter history.

## Report integrity
Every generated report should freeze reporting organization/branch, actor, generation timestamp, device reference, source coverage, result, limitations, evidence references, report version and digest. Download/view events must be audited. Do not expose direct owner PII or precise location in workshop reports.
