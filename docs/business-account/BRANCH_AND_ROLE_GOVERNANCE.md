# Branch and role governance

The existing `InstitutionalMember` role, permissions and `branchIds` remain authoritative. The business UI now offers explicit branch assignments and granular business permission selection for new existing-account invitations, and status actions for suspend/reactivate/remove. Business context checks membership status and permissions server-side; non-elevated business routes apply branch scope. Membership suspension therefore blocks subsequent protected requests that re-check active membership.

The institutional route now exposes explicit permission values for customer, transaction, inventory, supplier, purchase-order and stock-transfer operations. Existing owners cannot be overwritten by a staff invitation or demoted through the staff patch route. Full lifecycle certification, owner succession, all branch transfer/closure rules and browser tests remain outstanding.
