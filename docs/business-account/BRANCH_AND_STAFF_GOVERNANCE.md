# Branch and staff governance

Existing canonical `InstitutionalBranch` and `InstitutionalMember.branchIds` are reused. Business UI now creates, lists and toggles branch status through existing routes. Branch list, inspection list, case list and newly added operational resources apply server-side organization/branch filters. Branch creation/update APIs already exist.

Outstanding: branch edit/details/manager assignment UI, complete staff invitation acceptance/resend/revoke/role-change UI, branch membership assignment UI and concurrent-operation browser tests. Existing staff invitation flow is preserved.
