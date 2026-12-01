# SIMTRACE Realtime Event Registry

## Current source contracts

| Direction | Browser/client contract | Backend contract | Status |
|---|---|---|---|
| Client → server | `subscribe_device` with an IMEI | `join_device_room` with a device ID | MISMATCH; no server handler for the client event |
| Client → server | `subscribe_all_admin` | No matching handler | MISMATCH |
| Client → server | — | `join_organization_room` with an organization ID | Server-only contract; no active client call found |
| Client → server | — | `join_case_room` with a case ID | Server-only contract; no active client call found |
| Server → client | `location_update` expected by `LiveMap` | Server emits `realtime_event` | MISMATCH |
| Server → client | `alert` expected by `LiveMap` and `ToastProvider` | Server emits `realtime_event` | MISMATCH |
| Server → client | — | `realtime_event` | Server event; no matching listener found in scanned active client components |

## Security changes in this Phase 0 working copy

- Socket handshakes require a valid JWT; missing and invalid tokens are rejected.
- Anonymous guest fallback has been removed.
- Device and case room joins require signed `deviceIds` / `caseIds` claims, or `super_admin`.
- Organization room joins require a matching signed `organizationId` / `orgId` claim, or `super_admin`.
- Global unscoped events are delivered only to `super_admin` sockets until event-level tenant/resource authorization exists.
- Socket CORS uses the same configured origin allowlist as the HTTP API.

## Outstanding work

1. Define a shared typed event envelope and event-name constants.
2. Decide whether browser clients should send canonical `join_*` events or the server should provide a compatibility adapter; do not support both indefinitely.
3. Use stable resource identifiers consistently (IMEI is not interchangeable with a MongoDB device ID).
4. Add persisted account/session and organization membership validation before trusting token scopes.
5. Add authorization tests for each room and event category.
6. Add browser integration tests proving device updates and alerts reach only authorized recipients.

Until these contracts are aligned and tested, realtime location and alert workflows are **not certified end-to-end**.
