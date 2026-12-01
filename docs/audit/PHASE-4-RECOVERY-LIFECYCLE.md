# Phase 4 — Recovery Lifecycle and State Rules

```mermaid
stateDiagram-v2
  [*] --> ACTIVE: verified owner submits report
  ACTIVE --> UNDER_REVIEW: reviewer assigned
  ACTIVE --> AWAITING_OWNER_CONFIRMATION: owner reports possession
  UNDER_REVIEW --> AWAITING_OWNER_CONFIRMATION: owner reports possession
  ACTIVE --> ESCALATED: conflicting / third-party possession
  UNDER_REVIEW --> ESCALATED: reviewer escalates
  ESCALATED --> UNDER_REVIEW: reviewer reassignment
  AWAITING_OWNER_CONFIRMATION --> RECOVERED_CONFIRMED: password-reauthenticated owner confirms
  RECOVERED_CONFIRMED --> CLOSED: owner closes case
  ACTIVE --> WITHDRAWN: owner withdraws
  UNDER_REVIEW --> WITHDRAWN: owner withdraws
  ESCALATED --> WITHDRAWN: owner withdraws (device hold remains if dispute exists)
  ACTIVE --> REJECTED: reviewer rejects
  UNDER_REVIEW --> REJECTED: reviewer rejects
```

## Important invariants

1. Reporting does not transfer ownership.
2. Only the current verified owner can submit an owner-authorized report.
3. Only `active` or `recovered` device records can enter the lost state.
4. A single active report is permitted per device.
5. An active dispute, security hold or pending transfer blocks report activation.
6. A report changes SIMTRACE's internal device state only. It is not an OS-level lock, location or wipe.
7. Recovery update is not equivalent to confirmed recovery.
8. Recovery confirmation requires the verified owner and password reauthentication.
9. Third-party possession escalates to the Phase 3 dispute and security-hold workflow.
10. Closing or withdrawing does not restore previously revoked delegated grants.
11. A separate security hold or active dispute is never cleared by recovery closure.
12. Precise location is only selected for the verified owner's detail request; it is omitted from lists, reviewer queue and notifications.
13. Evidence references are accepted only if the records are available and malware-scanned clean.
14. Every material transition is recorded in the case history and AuditLog.

## Device state handling

| Event | Device state |
|---|---|
| Report activated | `lost`, `locked=true` (SIMTRACE internal flag) |
| Recovery update, owner possession | Remains `lost` pending confirmation |
| Recovery update, third-party possession | `suspended`, `securityHold=true`, dispute opened |
| Owner confirms recovery | `recovered`, `locked=false` |
| Owner withdraws | Restore recorded prior state only if no active dispute/security hold |
| Reviewer rejects/closes | Restore recorded prior state only if no active dispute/security hold |

Delegated grants are revoked on activation and are not restored automatically. This avoids reactivating stale or expired grants.
