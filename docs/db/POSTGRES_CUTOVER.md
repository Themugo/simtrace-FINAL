# SimTrace PostgreSQL/Supabase Cutover

## Objective
Move the canonical SimTrace backend persistence boundary from MongoDB/Mongoose to PostgreSQL hosted by Supabase, while retaining Redis for cache/queues and object storage for evidence/media.

## Non-negotiable migration rules
1. PostgreSQL is the system of record.
2. Every tenant-owned intelligence, case, evidence, telecom, location, alert, report, subscription and audit row carries `organization_id` where applicable.
3. Supabase Auth owns global identity; `organization_memberships` owns tenant membership and role assignment.
4. Evidence binaries are stored in object storage; PostgreSQL stores metadata, hashes, provenance and custody.
5. No client-provided organization ID is trusted for authorization.
6. Migration must be repeatable and reconciliation must compare counts, keys, relationships and hashes before MongoDB retirement.
7. MongoDB remains read-only during the validation window and is not deleted until acceptance criteria pass.

## Target runtime
- PostgreSQL/Supabase: source of truth
- Redis: cache, queues and transient realtime state
- Supabase Storage/S3-compatible storage: evidence/media
- Optional Neo4j/ClickHouse later for specialized workloads

## Cutover stages
1. Apply canonical migration.
2. Configure staging Supabase project.
3. Export Mongo collections into migration staging files.
4. Transform into canonical relational records.
5. Load in dependency order.
6. Reconcile counts, identifiers, foreign keys, tenant boundaries and hashes.
7. Switch repository implementations to PostgreSQL.
8. Run API, security, organization-isolation, realtime and workload tests.
9. Freeze Mongo writes, perform final delta migration.
10. Switch production traffic.
11. Keep MongoDB snapshot/read-only for rollback window.
12. Retire MongoDB only after acceptance sign-off.
