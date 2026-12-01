# Command Accountability Model

Supervisor relationships reference verified officer IDs and active unit scope. A command-chain query resolves the officer's active assignment, verified identity, active government authority, active unit and approved supervisor relationships. It fails closed for missing or ambiguous records. Supervisor relationship creation and approval are separate. Supervisor scope is not inferred from rank or client-supplied manager IDs.

A later hardening pass must add jurisdiction-specific acting-command and temporary delegation policies before production deployment.
