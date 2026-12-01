# Phase 4 — Permission Matrix

| Action | Current verified owner | Device delegate | Admin / super admin | Law-enforcement reviewer |
|---|---:|---:|---:|---:|
| Submit lost report | Yes | No | No owner bypass | No owner bypass |
| List own cases | Yes | No | No | No |
| Read own case | Yes | No | Reviewer queue only | Assigned cases only |
| Submit recovery update | Yes | No | No owner bypass | No owner bypass |
| Confirm recovery | Yes + password reauth | No | No owner bypass | No owner bypass |
| Close owner-confirmed case | Yes | No | Reviewer closure action | Assigned case only |
| View all review queue | No | No | Yes | No |
| View assigned review queue | No | No | Yes | Yes |
| Assign any eligible reviewer | No | No | Yes | Self-assign unassigned case only |
| Request information / escalate / reject | No | No | Yes | Assigned case only |
| Read precise location | Owner detail only | No | Not exposed in queue | Not exposed in queue |
| Read evidence content | Only through Phase 3 authorized private evidence flow | No | Only through authorized evidence flow | Only through authorized evidence flow |

The reviewer queue does not return precise coordinates. Reviewer role is sourced from the persisted account, not trusted from a client-supplied role claim. Device delegates and organization membership do not grant recovery-case access.
