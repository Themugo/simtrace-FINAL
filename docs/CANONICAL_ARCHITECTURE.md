# SimTrace Canonical Architecture

## Runtime decisions

- **Web:** Vite + React + TypeScript. `index.html -> src/main.tsx -> src/App.tsx` is the canonical web entry path.
- **Backend:** Node.js 22 + Express + TypeScript. PostgreSQL/Supabase is the canonical persistence layer. `backend/server.ts -> backend/src/server.ts -> backend/src/app.ts` is the canonical API entry path.
- **Authentication:** Supabase Auth is the canonical identity/session authority for the active backend.
- **Database:** PostgreSQL/Supabase is authoritative for active runtime persistence. Redis is used for realtime/background infrastructure where configured; BullMQ provides durable background queues.
- **Realtime:** Socket.IO with authenticated device/tenant context. Do not replace production realtime with simulated local state.
- **Mobile:** Expo/React Native remains a separate client. It is not part of the web or backend build.
- **Legacy code:** Previous backend generations and historical migration material are preserved under `backend/legacy/` and documented archives. Legacy code is reference/migration material only and is excluded from the production TypeScript build.

## Canonical domain boundary

The platform is a unified security/intelligence ecosystem with distinct domains:

- Device / Human Security
- Intelligence
- Network
- Protection
- Recovery
- Sentinel Vision
- Investigations
- Evidence

Sentinel remains a distinct investigative/evidence domain connected through the explicit bridge contract. Device identity remains authoritative in the device-security domain.

## Authorization boundary

Sensitive operations must follow:

`Authenticated Identity -> Organization Context -> Relationship -> Role -> Permission -> Module Entitlement -> Purpose -> Sensitivity -> Consent/Authorization -> Policy -> Audit`

Client-supplied organization identifiers are never trusted as authorization context. The active backend derives organization context from authenticated membership and repository operations are organization-scoped.

## Data and intelligence provenance

Intelligence follows:

`RAW SIGNAL -> VALIDATION -> SOURCE -> CONFIDENCE -> CORRELATION -> INTELLIGENCE -> DECISION SUPPORT -> ACTION`

Inferred or correlated intelligence must not silently become an asserted fact. Sensitive records retain source, timestamp, confidence, provenance, actor, organization, purpose, sensitivity and authorization context where applicable.

## Demo and simulation boundary

Demo, mock and in-memory services may exist for UI development or controlled tests, but they are not production authorities. Production claims require a real connected persistence/integration path and live certification evidence.

## Database boundary

MongoDB/Mongoose is **not** an active runtime architecture. Historical Mongo/Mongoose code may remain in `backend/legacy/` or explicitly classified historical tooling. It must not be mounted, imported, or used as production runtime truth.

## External integration boundary

Telecom, payment, storage, notification, device-network and other external integrations must be represented as explicit adapters/contracts. A configured interface or simulated provider must not be described as a live external integration until connected and certified.
