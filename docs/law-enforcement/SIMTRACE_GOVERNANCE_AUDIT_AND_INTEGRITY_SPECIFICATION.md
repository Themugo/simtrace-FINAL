# Governance Audit and Integrity

`GovernanceEvent` is an append-only application event model with monotonically increasing sequence, payload digest, previous hash and event hash. Each event hash covers its sequence, type, actor, resource, timestamp, payload digest and previous hash. Bootstrap and hierarchy lifecycle services append events.

This is tamper-evident at the application level, not immutable against a privileged database operator who can rewrite the complete chain. Production requires independent periodic hash anchoring, restricted database roles, backup retention and preferably external WORM/object-lock archival. Verification and archival tooling must be added before any claim of independently certified tamper resistance.
