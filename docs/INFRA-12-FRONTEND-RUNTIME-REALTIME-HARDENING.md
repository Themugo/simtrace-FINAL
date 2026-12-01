# INFRA-12 — Frontend Runtime & Realtime Contract Hardening

## Foundation

This phase starts from `SimTrace-E2E-Live-Staging-Ready.zip` and preserves INFRA-01 through INFRA-10 plus the E2E-01 through E2E-08 workflow restoration.

Sentinel integration remains out of scope.
Mongo/Mongoose remains retired from active runtime.

## Fixes applied

### 1. One browser runtime configuration boundary

Added `lib/runtimeConfig.ts` as the single source for browser REST and Socket.IO endpoints.

The following stale endpoint fallbacks were removed from active UI code:

- hard-coded `api.simtrace.site`
- hard-coded `simtrace.site`
- hard-coded `simtrace.enterprise.gov`
- inconsistent localhost ports (`4000` vs `5000`)
- duplicated `VITE_API_URL || ...` expressions
- duplicated `VITE_SOCKET_URL || ...` expressions

Development retains a localhost convenience fallback. Production does not silently select an unrelated hard-coded SimTrace host.

### 2. Realtime client is now real

Replaced the simulated `socketClient` heartbeat with a real Socket.IO client using the same access token as the HTTP API.

The client now handles:

- connect/disconnect state
- authentication token
- connection errors
- `realtime_event`
- event-type subscriptions
- organization/device/case room helpers

### 3. LiveMap event contract corrected

The old frontend emitted `subscribe_device` and `subscribe_all_admin`, which are not backend Socket.IO events.

LiveMap now uses the backend's canonical `join_device_room` contract and canonical device IDs.

Location updates are consumed from `realtime_event` using `DEVICE_LOCATION_UPDATED`.

### 4. Device telemetry realtime bridge

The `/api/track` workflow remains device-key authenticated and organization-bound. When valid latitude/longitude data is present, the backend now emits an organization-scoped `DEVICE_LOCATION_UPDATED` realtime event after persistence.

This keeps the event path behind the existing authenticated device workflow instead of adding an alternate ingestion path.

### 5. Notification/toast realtime contract

The global toast provider now follows authenticated application state and subscribes through the canonical Socket.IO client. It no longer creates an independent socket with a stale endpoint or listens for obsolete event names.

### 6. Browser E2E ownership

The root `e2e:browser` command now delegates to the dedicated `e2e` package, where `@playwright/test` is declared. This removes the previous root-script/dependency mismatch.

## Static validation

Run from the repository root:

```text
npm run e2e:runtime-contract
npm run e2e:static
npm run e2e:imports
npm run e2e:transpile
```

The phase was validated with:

- runtime contract audit: PASS
- application API contract audit: PASS
- relative import integrity: PASS
- TypeScript/TSX transpilation: PASS

## Not certified here

This phase does **not** claim:

- a live PostgreSQL/Supabase deployment
- a live Redis deployment
- Supabase Auth acceptance
- real browser execution against staging
- RLS cross-organization isolation against live data
- WebSocket acceptance against a live backend
- backup/restore execution

Those remain part of the live staging certification gate.
