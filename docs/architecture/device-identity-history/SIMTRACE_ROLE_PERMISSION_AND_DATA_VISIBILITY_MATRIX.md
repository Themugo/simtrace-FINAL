# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Permission matrix (target policy; enforce server-side)
| Capability | Owner | Buyer | Technician | Centre manager | Centre owner | Compliance | SIMTRACE support | Investigator | Law reviewer | Super Admin |
|---|---|---|---|---|---|---|---|---|---|---|
| Register/claim device | Own | Own claim | No | No | No | Review | Support-limited | No | No | Controlled |
| View full owner history | Own | Receipt/own case | No | No | No | Case basis | No by default | Authorized case | Authorized case | Break-glass audited |
| Submit internal check | No | Own check | Org permission | Org permission | Org permission | Yes | No | Yes | Yes | Yes |
| View privacy-safe adverse result | Own | Own receipt | Branch scope | Org scope | Org scope | Case scope | Limited | Case scope | Case scope | Audited |
| View owner identity | Own | Own disclosed details | No | No | No | Need-to-know | No by default | Case basis | Case basis | Break-glass |
| Submit evidence | Own | Own purchase/case | Assigned job | Org job | Org job | Case | Support case | Case | Case | Audited |
| View/download evidence | Own authorized | Own submitted | Job-limited | Org/job scope | Org scope | Case scope | No by default | Case scope | Case scope | Break-glass |
| Raise dispute | Own | Own claim | No (refer customer) | Refer/escalate | Refer/escalate | Review | No | Case action | Case action | Govern |
| Submit sighting | No | No | If permission | Org | Org | Yes | No | Yes | Yes | Yes |
| Cross-org intelligence | No | No | No | No | No | Limited | No | Purpose-bound | Purpose-bound | Audited governance |
| Sensitive location | Consent-based owner | No | Never | Never | Never | Exceptional legal basis | Never by default | Explicit legal authorization | Explicit legal authorization | Break-glass audited |

## Enforcement rules
- Authentication and persisted-account check on relevant routers.
- Organization membership must be active.
- Organization must be verified/active where required.
- Branch IDs must be checked against membership, not trusted from request body.
- Do not interpret an empty branchIds array as unrestricted access for ordinary members; require explicit policy.
- All evidence downloads and sensitive history views need authorization basis and audit.
- Super Admin access is not a blanket bypass for privacy law; use reason, ticket/case, time-limited access and immutable audit.
- Location history is consent/purpose scoped and excluded from ordinary repairer APIs.
