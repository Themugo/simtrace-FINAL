# INFRA-02 — Service / Controller / Job / WebSocket Repository Migration

## Objective
Move active backend consumers from the legacy `PostgresRepository` compatibility facade to the canonical domain repository registry without changing public API behavior or adding product features.

## Completed
- AI feature extraction uses `repositories.intelligence`.
- Risk, anomaly and recommendation services use canonical repositories.
- Intelligence graph service uses `repositories.intelligence`.
- Intelligence, AI and live controllers use canonical repositories.
- Authentication service and authentication middleware use `repositories.user`.
- WebSocket authentication uses `repositories.user`.
- Cleanup job no longer performs direct SQL; it uses infrastructure health state.
- Active `backend/src` has no imports of `repositories/postgres.repository` outside the compatibility export itself.
- Active `backend/src` has no direct PostgreSQL query usage outside database infrastructure and repository code.

## Compatibility boundary
`backend/src/repositories/postgres.repository.ts` remains temporarily available only as a migration compatibility facade. It is not imported by active services/controllers/jobs/websocket handlers.

## Invariants
1. PostgreSQL/Supabase remains the canonical system of record.
2. Organization IDs remain explicit on sensitive reads and writes.
3. Existing API response shapes are preserved where legacy repository mappers were previously used.
4. Supabase Auth remains the authentication authority.
5. Redis/cache/realtime behavior is unchanged.
6. No Sentinel integration is introduced.
7. No new product features are introduced.

## Validation performed
- Active backend source search: no compatibility-facade imports outside the facade/index export.
- Active backend source search: no direct PostgreSQL query usage outside `db/`, `config/database.ts`, and repositories.
- TypeScript source transpilation/syntax validation is required before release packaging.

## Not yet production-certified
A real dependency install, Node 22 build, live Supabase/PostgreSQL integration test, Redis/WebSocket test, API/E2E test, organization-isolation test, and load test require the target staging environment.
