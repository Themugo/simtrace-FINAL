# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Test environments
- Disposable MongoDB replica set for transactions/index behavior; do not run destructive migrations on production.
- PostgreSQL instance only for affected commercial dependencies.
- Mock provider adapters with deterministic failure modes; no production credentials.
- Browser tests at desktop and mobile viewport widths; device camera/OCR tests use mocks plus supported physical-device testing.
- Two organizations, multiple branches and roles for tenant-isolation tests.

## Required scenarios
1. Register legitimate device; submit evidence; verify ownership; history shows ordered registration/verification.
2. Submit lost/theft incident; ensure evidence, reviewer notification and later inspection warning.
3. Good-faith buyer check; preserve exact result/time/source and attach purchase proof.
4. Good-faith repairer sees warning; acknowledgment and pause/review decision captured.
5. Same device at multiple authorized workshops; correlate sightings without exposing unrelated customer data.
6. Complete ownership transfer; sender/recipient confirmations and historical ownership preserved.
7. Open dispute; apply hold; block sensitive actions; retain resolution history.
8. Recover device; current alert resolves but historical incident remains.
9. Conflicting identifiers; create observation/manual review, not accusation.
10. False report; preserve allegation, adjudication and correction events.
11. Evidence upload; verify digest, malware state, custody chain, legal hold and unauthorized download denial.
12. Tenant isolation across organizations, branches, devices, reports, evidence and sightings.
13. Staff permissions by role and branch, including no branch assignment and empty branchIds.
14. Scanner denied camera, unsupported camera, low light, OCR error, invalid check digit and manual fallback.
15. Provider unavailable; result stays unavailable/pending and never maps to no adverse record.

## Additional invariants
- `NO_INTERNAL_ADVERSE_RECORD` is not "clean" or universal clearance.
- Device recovery never deletes incident history.
- No ordinary repairer response contains owner identity, precise location or unrelated case evidence.
- Duplicate request keys do not duplicate inspection usage or event records.
- All timestamps preserve occurredAt and server receivedAt.
- History API indicates partial-source failure.
- Customer quotation decision is distinguishable from staff entry.
- Branch access enforced on server, including list/detail/download paths.

## Certification gates
1. Static/source checks.
2. Unit tests.
3. Mongo integration tests.
4. API authorization and tenant-isolation tests.
5. Browser E2E.
6. Physical scanner capability tests.
7. Provider sandbox tests, only if onboarded.
8. Production canary and monitoring.
A gate is not passed because a later gate has not been attempted.
