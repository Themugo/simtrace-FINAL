# Business permission matrix

The existing `InstitutionalMember.permissions` array remains the authority. This phase adds explicit permission values for customer read/create, transaction read/create, inventory read/manage/move, supplier read/manage, purchase-order read/create/approve/manage/receive, and stock-transfer read/create/approve/dispatch/receive to the existing staff invitation validator. Owner and institution-admin elevated behavior remains governed by existing context logic. Non-elevated users must be active members and hold the exact permission required by the route; branch scoping is enforced server-side.

The UI presents granular business permission choices and branch assignments for invitations. A full centralized permission catalogue and independently tested role templates are not yet certified.
