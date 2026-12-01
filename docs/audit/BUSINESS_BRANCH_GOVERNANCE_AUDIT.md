# Business Branch Governance Audit

The initial business inspection schema already had a nullable `branchId`, but no canonical branch model. Added `InstitutionalBranch` scoped to one `InstitutionalPartner`, unique branch code per organization, lifecycle states, manager, contact and location metadata.

Added branch list/create/update endpoints. Creation and updates require `business.branch.manage`; reads require `business.branch.read`. Branches must be active to be selected for new inspections. Institutional memberships now support `branchIds`; branch-scoped members have inspection, report and case lists restricted to those branch IDs. Organization owners and institutional admins retain organization-wide visibility.

Remaining: branch member assignment UI and full staff invitation management UI are not completed; branch-scoped usage and dashboard aggregations need runtime/browser validation. Legacy members with no `branchIds` retain existing organization permissions, so operators must assign explicit branch scopes when moving to branch-level access.
