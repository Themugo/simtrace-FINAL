# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Existing implementation
`Device` stores owner, ownership verification status, verification requests and ownership history. `DeviceOwnershipClaim` supports pending manual review, reviewing, approved and rejected states with evidence references, assigned reviewer and decision actor/time. `device.routes.ts` mounts claim, verification and transfer initiation/accept/confirm/decline/cancel routes.
Transfer lifecycle is represented on the device/transfer workflow rather than a separate canonical ownership registry.

## Verified ownership evidence methods
- purchase_receipt
- manufacturer
- carrier
- organization_assignment
- other

## Audit conclusions
- Ownership is not merely a current `owner` field: claims, verification requests, transfer workflow and embedded ownership history all matter.
- A pending claim must not overwrite verified ownership.
- Transfer initiation is not completed ownership transfer. Require both sender/recipient confirmation according to existing workflow before changing current owner.
- Disputes and security holds must block sensitive ownership/transfer actions according to server-side rules.
- Evidence references should be preserved and reviewer decisions must be auditable.

## Required target state (additive)
1. Every ownership event has a stable event ID, prior owner reference, new owner reference, event type, actor, evidence refs, decision status, occurredAt, receivedAt and source record.
2. Pending, declined, cancelled, disputed and completed transfer events remain distinguishable.
3. The current owner pointer is derived/maintained transactionally with completed transfer history; never silently rewrite the past.
4. Buyer can attach dated proof and inspection receipt; the check result is frozen as-of check time.
5. Dispute resolution adds a decision event; it does not erase the initial claim or prior owner.
6. Reconciliation job detects mismatch between current owner and last completed ownership event; it must report, not auto-correct, until reviewed.

## Open technical questions
- Are all ownershipHistory mutations append-only in every route path?
- Are transfer and device owner updates atomic under MongoDB transaction requirements?
- What exact permission matrix governs reviewers, admins and device managers?
- Are timestamps server-generated and immutable in all event writes?
