# PostgreSQL + Supabase Cutover Runbook

## Canonical runtime
- PostgreSQL is the only canonical application datastore.
- Supabase Auth owns identity, access tokens and session lifecycle.
- The backend stores users, organization memberships and authorization data in PostgreSQL.
- Redis remains cache/realtime/queue infrastructure.
- MongoDB exists only under `migration/` as a read-only migration source.

## Runtime environment
Required for production:
- `POSTGRES_URL` (or `DATABASE_URL`)
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `REDIS_URL`

Mongo credentials must not be configured on the canonical backend runtime.

## Migration order
1. Apply `supabase/migrations/*.sql` using `npm run db:migrate`.
2. Freeze Mongo writes for the migration window.
3. Install migration-only dependencies in `migration/` and run `node mongo-to-postgres.mjs` with `MONGO_URI` and `POSTGRES_URL`.
4. Run `node migration/reconcile.mjs` from the repository root and retain the JSON output as the migration evidence artifact.
5. Verify foreign-key integrity, organization isolation and evidence hashes.
6. Provision/verify Supabase Auth users and active organization memberships.
7. Start the backend with PostgreSQL + Supabase only.
8. Run API, WebSocket, Redis, browser and load staging tests.
9. Keep Mongo read-only until acceptance and rollback sign-off.
10. Archive the Mongo source according to retention policy; never delete it as part of the application deployment.

## Rollback
Rollback means routing the application back to the previous release while preserving PostgreSQL and Mongo source data. Do not run destructive reverse migrations or delete Mongo source records.
