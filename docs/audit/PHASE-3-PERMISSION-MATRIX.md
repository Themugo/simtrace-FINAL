# Phase 3 — Device Permission Matrix

| Actor / state | View device | Edit profile | Submit evidence | Transfer | Grant/revoke delegation | Review claim/dispute |
|---|---:|---:|---:|---:|---:|---:|
| Registered current account, ownership pending | Yes | Yes | Yes | No | No | No |
| Verified current owner | Yes | Yes | Yes | Yes, unless hold | Yes, unless hold | No |
| Pending ownership claimant | No general device access | No | Only for an active dispute through its reporter evidence scope | No | No | No |
| Delegated family/caregiver | Only with active `view` grant | Only with active `manage` grant | No | No | No | No |
| Organization delegate | Only with active grant and current organization membership | Only with active `manage` grant and membership | No | No | No | No |
| Admin/super_admin | Reviewer endpoints only | Not automatically an owner | Review metadata/private evidence endpoint | No implicit owner transfer | No implicit owner delegation | Yes |
| Disabled/suspended account | No authenticated access | No | No | No | No | No |
| Device under active dispute/security hold | Limited read access | Basic profile operations only where permitted | Evidence submission may continue | Blocked | Blocked | Reviewer only |
| Former owner after transfer | No current-owner privileges | No | No | No | No | Reviewer only |

## Rules

- Registration is not verification.
- A registrant can submit evidence but cannot transfer or delegate until ownership is verified.
- Delegation is device-scoped, explicit, revocable and time-bounded when an expiry is supplied.
- Organization membership is rechecked when organization delegation is used.
- Organization membership alone grants no device permission.
- Admin role does not automatically make the admin the device owner.
- A dispute security hold blocks transfers and new delegation grants until adjudication.
- Only reviewer roles can assign/review claims, verify ownership or resolve disputes.
- A reviewer decision requires a written reason. Ownership reassignment to a dispute reporter additionally requires clean private evidence.
