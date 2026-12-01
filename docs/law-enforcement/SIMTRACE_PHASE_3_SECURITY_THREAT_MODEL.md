# Phase 3 Security Threat Model

Threats: self-enrolment, invitation theft/replay, duplicate personnel identities, account-link hijacking, self-verification, verifier collusion, self-approval, assignment scope escalation, stale JWT privilege, former-station access, supervisor scope abuse, personnel enumeration and audit tampering.

Controls implemented: existing persisted-session authentication; HMAC personnel identifiers; one-time token digests; unique account link; authority state check; verified identity + active assignment + active role grant resolution; unit-scope checks; independent verifier identity/grant check; submitter/approver separation; effective-date checks; active-assignment uniqueness; paginated minimal projections; governance events; default-deny fallback.

Residual risks: no external identity provider, no independent first-command bootstrap implemented, database transactions not yet certified, no rate-limit configuration specific to these endpoints verified, no independent WORM audit archive, and no penetration test.
