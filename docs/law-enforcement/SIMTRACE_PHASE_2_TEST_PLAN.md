# Phase 2 Test Plan

1. Verify foundation archive digest and ZIP integrity.
2. Verify signature success for a generated synthetic Ed25519 keypair; reject altered payload, bad signature, unknown key, expired artifact and malformed digest.
3. Reject missing approval roles, duplicate approval actors, self-approval and illegal state transitions.
4. Verify bootstrap rejects duplicate nonce/authority and second root; verify successful bootstrap remains `ADOPTION_VERIFIED`, never `ACTIVE`.
5. Verify hierarchy rejects missing/inactive/wrong-type/cross-jurisdiction parent, duplicate official code, root creation through ordinary service and out-of-scope actor.
6. Verify submitter cannot approve; valid distinct approver can approve; status transitions preserve version history and emit audit events.
7. Verify station uses the same unit model, is command-scoped and not publicly searchable.
8. Verify `/api/law-enforcement/status` remains non-operational and all other module paths remain default-deny.
9. Run P0 and existing runtime/governance static regression audits.
10. Run backend/frontend type-check, tests, MongoDB replica-set transaction tests and browser E2E when dependencies and infrastructure are available.
