# Phase 3 — Device Dispute Workflow

1. An authenticated account submits a dispute against a known device with a reason and description.
2. The server creates a `DeviceDispute` record. A unique partial index permits only one active dispute per device.
3. The device is conditionally placed on `securityHold`; open ownership transfers are marked disputed.
4. In-app security notifications are attempted for the reporter and current owner.
5. The reporter can request private evidence upload while the dispute is active, then attach evidence IDs to the dispute.
6. An admin/super_admin assigns the dispute by recording reviewer notes.
7. The reviewer inspects evidence through the private evidence provider workflow. The ordinary API does not return provider object keys.
8. Resolution requires a written reason and an explicit outcome:
   - `owner_confirmed`: retain the current owner and restore the pre-dispute state (except an interrupted transfer returns to active).
   - `reporter_confirmed`: only permitted when reporter evidence records are available and malware-scanned clean; the device owner is changed and previous delegations are cleared.
   - `rejected`: retain the current owner and restore the pre-dispute state.
9. The device state is conditionally updated against the active dispute ID/security hold. The dispute is marked resolved, transfer records are updated, and in-app notifications are attempted.
10. The complete decision remains in dispute, ownership-history and audit records.

## Consistency limitation

The device record, dispute record, transfer record, notification record and audit record are separate MongoDB documents/collections. The current implementation uses a unique active-dispute index and conditional updates to prevent common concurrent decisions, but does not claim a cross-collection ACID transaction. Verify replica-set transaction support and add reconciliation/recovery tests before production.
