# U-02.6 Unified Workspace

**Status:** Foundation connected to the canonical backend workspace endpoint.

The workspace flow is now:

`Authenticated session -> /api/platform/workspace -> organization context -> entitlement snapshot -> module visibility`

The backend owns organization context. The frontend does not provide an organization identifier.

The workspace is intentionally limited to the existing module catalog and does not introduce new product features during U-02.
