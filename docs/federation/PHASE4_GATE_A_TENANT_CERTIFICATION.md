# Gate A — Institutional Identity and Tenant Isolation

**Status: `implemented_unverified`**

## Implemented in this checkpoint

- Explicit organization role matrix: owner, institution administrator, security administrator, operations manager, request officer, compliance officer, technical integration administrator, investigator, claims officer, auditor and viewer.
- Role assignment is constrained by inviter role. Only an owner can assign institution administrator; organization ownership cannot be assigned through staff invitation.
- Assigned permissions are validated against the role policy, including controlled business/repairer permission families.
- Invitation email must match the email on the existing SIMTRACE account. Invitation acceptance remains bound to authenticated user ID, pending status and expiry.
- Tenant resolver requires an active member, active verified partner and unexpired institutional verification. Effective permissions are role-filtered.

## Not yet proven

- No live database was available for cross-tenant read/write adversarial tests.
- No complete automated route inventory was executed to prove every institutional route checks the correct permission.
- Background jobs, exports and every reporting endpoint have not been independently tested for tenant leakage.
- No independent authorization review has been performed.

## Required before `passed`

Run disposable MongoDB integration tests for tenant A/B read, write, IDOR, invitation substitution, suspended/revoked membership, privilege escalation, background job scoping, export isolation, search and delivery isolation. Verify all protected routes and positive authorized journeys. Do not mark Gate A passed on static source inspection alone.
