# U-02.5 Frontend / API Alignment

**Status:** Implemented for the unified workspace boundary; broader page-by-page convergence remains in U-02.

## Changes

- Added canonical frontend API methods for `/api/platform/modules` and `/api/platform/workspace`.
- Added a canonical `/workspace` route with `/unified-workspace` compatibility alias.
- UnifiedWorkspace now loads its state from the authenticated backend instead of rendering an unconditional static module snapshot.
- The workspace displays entitlement state returned by the backend and fails visibly when the authenticated API cannot be reached.
- No fake/in-memory fallback was introduced.

## Boundary

Existing pages and services that still use simulated/in-memory data remain classified as partial integrations. They are not silently represented as production-backed.
