# Route and worker composition

**Status: PARTIALLY IMPLEMENTED.**

Added a connection-bound persistence composition helper that creates authority models and repositories from an explicit connection. Authority startup invokes this composition for validation and then fails closed. Provider route composition continues to exclude operational law-enforcement routes; no authority operational router or worker was activated.

Existing service modules and workers have not all been converted to injected dependencies. In particular, the legacy notification worker and provider notification services remain outside this stage's authority persistence graph. This is intentional; notification sovereignty is Stage 1G.

