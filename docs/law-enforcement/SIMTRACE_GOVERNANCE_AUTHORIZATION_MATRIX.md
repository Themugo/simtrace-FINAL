# Governance Authorization Matrix

| Capability | Permitted authority | Prohibited actors |
|---|---|---|
| Establish initial root authority | Out-of-band signed government bootstrap | Public user, SIMTRACE admin, station |
| Verify adoption artifact | Configured government public-key trust and distinct signed approvals | Ordinary app role |
| Create subordinate unit | Delegated actor scoped to active parent | Unscoped user, station creating command |
| Approve unit | Different delegated actor scoped to same parent | Original submitter |
| Suspend/close unit | Delegated actor scoped to parent with reason digest | Out-of-scope unit actor |
| Search registry | Future authenticated scoped governance interface only | Public endpoint |
| Police operational access | Not enabled in Phase 2 | All actors until separate release gate |

Frontend visibility is never authorization. Backend services must receive authenticated actor and explicit parent scope from trusted server-side assignment records in the later officer-governance phase. The current service accepts scope as a trusted internal argument and is not exposed as an API.
