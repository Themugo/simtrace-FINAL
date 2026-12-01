# U-02.1 Canonical Truth

**Status:** Completed as a documentation/runtime-alignment pass.

## Canonical stack

| Boundary | Canonical implementation |
|---|---|
| Web | Vite + React + TypeScript |
| API | Node.js 22 + Express + TypeScript |
| Auth | Supabase Auth |
| Persistence | PostgreSQL / Supabase |
| Realtime | Socket.IO |
| Queues | BullMQ |
| Realtime/background infrastructure | Redis |
| Mobile | Expo / React Native, separate client |
| Historical runtime | `backend/legacy/` only |

## Rules established

1. MongoDB/Mongoose is not an active runtime dependency.
2. PostgreSQL/Supabase is the active persistence direction.
3. Sentinel remains a separate investigative/evidence domain connected through the bridge contract.
4. Organization context comes from authenticated membership, never from a trusted client-supplied organization ID.
5. Demo/in-memory services are not production authorities.
6. External integrations require explicit adapters and live evidence before being described as connected.
7. Inferred intelligence must remain distinguishable from verified facts.

## Alignment changes

- Replaced the stale canonical architecture document that described MongoDB/Mongoose as active.
- Replaced the local Docker development definition that started MongoDB with a PostgreSQL + Redis infrastructure definition.
- Moved the Mongo-based user seed script into `backend/legacy/tooling/` so historical tooling remains preserved without sitting in the active script boundary.
- Added explicit authentication and organization middleware to the unified platform routes.

## Remaining U-02.1 documentation debt

Historical MongoDB/Atlas and Railway documentation remains intentionally preserved for continuity. It must be clearly classified as historical/legacy where it is referenced; it is not an instruction to restore MongoDB runtime architecture.
