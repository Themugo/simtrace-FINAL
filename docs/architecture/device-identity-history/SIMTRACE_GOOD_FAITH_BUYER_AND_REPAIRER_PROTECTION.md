# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Principle
A device match, repair encounter, SIM change, location overlap, identifier mismatch or adverse report does not establish that a buyer, seller, repairer or technician knew of theft or participated in it.

## Buyer journey
1. Buyer checks before purchase; server records identifier observation, capture method, exact check time, source coverage and result.
2. Buyer saves a signed/immutable receipt reference containing the result as-of check time, limitations and digest.
3. Buyer records purchase date/time and optional seller details/proof only where lawfully supplied.
4. If later incident conflicts with purchase chronology, buyer can submit evidence and request review.
5. Case review preserves original check receipt, purchase proof, allegations and adjudication/correction as separate events.

## Repairer journey
1. Capture customer consent and device condition/custody.
2. Identify device using manual or supported scan; record provenance.
3. Perform SIMTRACE internal check and disclose source/coverage.
4. If warning: show factual state, incident status and safe next action without disclosing owner identity/location.
5. Record who saw the warning, acknowledgment time and decision (pause, request review, permitted continuation, decline).
6. Preserve intake photos, customer statement and handover.
7. Provide a dispute/escalation channel and receipt.

## Result language
Use states such as NOT_CHECKED, PENDING, PROVIDER_UNAVAILABLE, NO_INTERNAL_ADVERSE_RECORD, ACTIVE_LOST_REPORT, ACTIVE_STOLEN_REPORT, OWNERSHIP_DISPUTE, IDENTIFIER_CONFLICT, POSSIBLE_IDENTITY_CHANGE, MANUAL_REVIEW_REQUIRED, RECOVERED_OR_CLOSED_INCIDENT. Existing enum values must be mapped explicitly; do not silently rename old persisted values.
`NO_INTERNAL_ADVERSE_RECORD` must say: "No adverse record found in the SIMTRACE sources checked as of [time]. This is not universal registry clearance or proof of clean title."
Recovered/closed incidents remain visible as historical records, not active warnings.

## Temporal proof
Persist incident occurredAt/receivedAt, purchase time/source, inspection time, warning display time, acknowledgment time, repair decision time and subsequent ownership events. Distinguish asserted time from server-confirmed time.
