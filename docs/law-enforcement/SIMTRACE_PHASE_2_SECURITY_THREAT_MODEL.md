# Phase 2 Security Threat Model

| Threat | Control in this phase | Remaining limitation |
|---|---|---|
| SIMTRACE administrator self-appoints as police authority | No authority-creation API; signed out-of-band bootstrap only | Production key ceremony is external |
| Forged adoption document | Detached signature verified against externally provisioned public key; document digest recorded | Actual issuer/key ownership must be verified by government |
| Replay or duplicate bootstrap | Unique nonce and authority ID; transaction and root-existence check | Requires replica-set transaction support |
| One person self-approves | Three required approval roles and distinct actors; transition helper rejects actor overlap | Real approver identity federation is not implemented |
| Hierarchy privilege escalation | Parent scope, type and jurisdiction validation; submitter/approver separation | No live government assignments/API yet |
| Cross-jurisdiction access | Service filters and parent validation bind authority/jurisdiction | Future identity/assignment service must supply trusted scope |
| Audit rewrite | Hash-linked sequence | External WORM anchoring not yet deployed |
| Accidental operational release | Status always reports operational access false; route catch-all remains 503 | Independent release controls remain future work |

No operational personal data, device search, incident, evidence disclosure or location access is implemented in this phase.
