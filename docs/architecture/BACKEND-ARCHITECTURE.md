# SIMTRACE Backend Architecture

## Active runtime decision

**Authoritative backend runtime: the modular Express application under `backend/src/`.** The configured backend package scripts start `backend/server.ts`; that file delegates to `backend/src/server.ts`. The modular server connects MongoDB, calls `createApp()`, initializes WebSockets, and listens on `env.PORT`. `backend/src/app.ts` mounts the modular router.

## Runtime chain

```text
backend/package.json (start/dev: tsx server.ts)
  -> backend/server.ts
    -> backend/src/server.ts
      -> backend/src/config/environment.ts
      -> backend/src/config/database.ts (Mongoose)
      -> backend/src/app.ts
        -> backend/src/routes/index.ts
          -> health.routes.ts
          -> auth.routes.ts
          -> live.routes.ts
          -> intelligence.routes.ts
          -> ai.routes.ts
      -> backend/src/websocket/socket.server.ts
```

## Route reality

The active router mounts five route modules and 16 declared endpoints. The AI, intelligence and live-operations route groups are now restricted to the `super_admin` role until tenant/resource-scoped authorization is implemented. The legacy `backend/routes/` directory contains 77 modules and 992 local route declarations, but those routers are not mounted by `backend/src/routes/index.ts` and no import from the active route index mounts them. They are not production-reachable through the current modular Express app merely because their files exist.

The legacy route modules include substantial account, device, IMEI, recovery, telecom, police, billing, marketplace, GDPR, notification and administration functionality. They must be mapped and migrated deliberately; mounting all legacy routes indiscriminately would create authorization, data-model and compatibility risks. The frontend API consumer scan found 95 unique API path literals, but only three match active modular route declarations; see `../audit/FRONTEND-API-CONSUMER-RECONCILIATION.md`.

## Ownership

| Concern | Current owner | Status |
|---|---|---|
| Process entry | `backend/server.ts` | Active delegator |
| Bootstrap | `backend/src/server.ts` | Active |
| Express middleware and app | `backend/src/app.ts` | Active |
| API route registry | `backend/src/routes/index.ts` | Active |
| Modular controllers/services | `backend/src/controllers`, `backend/src/services` | Active where imported |
| Production TypeScript build scope | `backend/tsconfig.json` (`server.ts`, `src/**/*.ts`) | Legacy route/model generations retained but excluded from active runtime build pending migration |
| Legacy route modules | `backend/routes/` | Unmounted; migration inventory required |
| Legacy database exports | `backend/db/index.ts` | Used by legacy routes/tests; not imported by active modular runtime in source scan |
| Modular models | `backend/src/models/` | Used by active controllers/services |
| Legacy models | `backend/models/` and `backend/db/index.ts` | Ownership and duplication require migration review |

## High-priority findings

1. Active modular login previously issued JWTs for synthetic user IDs without checking persisted credentials. It now fails closed with HTTP 503 until persisted-user authentication is migrated.
2. An active intelligence graph service import pointed to a nonexistent model path; it has been corrected to `backend/src/models/intelligenceEvent.model.ts`. The backend production TypeScript build is scoped to the authoritative `server.ts` and `src/**/*.ts` runtime; legacy modules remain preserved for separate migration and test work.
3. The modular `/api/auth` router currently exposes only `POST /login` and `GET /me`; registration, password recovery, email/phone verification, profile and password lifecycle endpoints remain in the legacy auth router and are not mounted in the active runtime.
4. The legacy auth router contains a persisted-user flow using `User`, bcrypt, account lockout, email verification and OTP. It is not yet safe to mount without migrating its dependencies, token claims, model ownership and tests.
5. Global intelligence, AI and live-operations route groups now require authenticated `super_admin` access. This is intentionally restrictive because their current queries are global and lack tenant/resource scoping.
6. WebSocket connections now require a valid JWT; anonymous/invalid-token guest fallback has been removed. Device/case room joins require signed resource scopes, organization room joins require a matching signed organization claim, and unscoped global events are sent only to `super_admin` sockets. Persisted membership and session-revocation checks remain Phase 1 work.
7. The active backend CORS policy previously reflected all origins; it now uses an explicit configured allowlist.
8. `backend/src/config/redis.ts` is an in-memory Map simulation; its `init()` does not connect to Redis. `backend/src/jobs/queues.ts` is an in-memory simulated queue, not the declared BullMQ durable queue. Redis has therefore been removed from the current Compose stacks until a real adapter is implemented. Do not claim durable queue/Redis operation.
9. `backend/src/controllers/live.controller.ts` previously reported hardcoded `activeDevices: 142` and `currentAlerts: 3`; the working copy now returns `null` and `metricsAvailability: not_configured` until real sources are connected. Queue metrics are also explicitly unavailable.
10. The backend is MongoDB/Mongoose-backed. Any deployment sample declaring PostgreSQL as `DATABASE_URL` is incompatible with this runtime.
11. Frontend and backend realtime contracts are inconsistent: the browser emits `subscribe_device` / `subscribe_all_admin` and listens for `location_update` / `alert`, while the server accepts `join_device_room` / `join_organization_room` / `join_case_room` and emits `realtime_event`. See `REALTIME-EVENT-REGISTRY.md`.

## Legacy route disposition

All legacy route modules are classified as **INVESTIGATE** at this stage. No route is silently retired. `LEGACY-ROUTE-RECONCILIATION.md` lists each module, route count and local route declarations. Phase 1 and subsequent domain phases must assign retain/migrate/consolidate/retire decisions after authorization, schema and consumer review.
