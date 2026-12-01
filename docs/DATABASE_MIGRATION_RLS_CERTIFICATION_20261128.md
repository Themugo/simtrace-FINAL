# SIMTRACE Database Migration and RLS Certification — 28 November 2026

## Database architecture found

- MongoDB/Mongoose is the operational application store for users, devices, evidence, family safety, institutional records, AI execution/review records, notifications and related operational workflows.
- PostgreSQL is separately configured through `POSTGRES_URL` for canonical commercial, invoice, payment, refund, settlement and accounting ledgers.
- Redis is declared for queue/cache operations, but no Redis service or URL was available in this execution environment.
- Supabase SQL migrations define the PostgreSQL schema, constraints, indexes, triggers and row-level-security policies.

The INFRA-09 static validator previously misclassified Mongoose references as legacy persistence even though the project explicitly uses MongoDB as its operational store. The validator was corrected to validate the intentional MongoDB/PostgreSQL split and to reject hard-coded MongoDB credentials instead.

## Migration correction

Two SQL files shared the migration version `20260917040000`. This is unsafe for migration systems that identify migrations by the 14-digit version. The INFRA-09 migration was renamed to `20260917045000_infra09_security_compliance.sql`, preserving its order after INFRA-08 and before INFRA-10. Its `security_policy_versions_read` policy is now dropped before recreation so the migration can safely be replayed against a database where the earlier same-version migration may already have applied.

All migration filenames now have a 14-digit version prefix and unique versions according to the production preflight audit.

## Source-level verification

- Existing operational migration files remain additive where designed.
- Commercial tables use RLS with closed-by-default policies where specified.
- Tenant-scoped composite foreign keys were added for payment/invoice and refund/payment ownership in the commercial final migration.
- The commercial RLS certification script exists but requires a live PostgreSQL/Supabase connection and real database roles.
- MongoDB migrations are represented by explicit migration scripts and model definitions; no MongoDB service was available to execute them.

## Runtime certification not performed

No PostgreSQL server, `psql`, `pg_isready`, MongoDB server/replica set, Docker, or database credentials were available. Consequently, none of the following is claimed:

- clean database migration execution;
- upgrade of a representative existing dataset;
- live RLS evaluation under separate authenticated roles;
- SELECT/INSERT/UPDATE/DELETE tenant-isolation adversarial tests;
- PostgreSQL or MongoDB concurrency testing;
- deadlock, rollback, interruption, backup/restore or recovery tests.

## Required deployment test sequence

1. Provision disposable PostgreSQL matching the target managed-service version and a disposable MongoDB replica set matching the declared deployment topology.
2. Export the current migration history before applying any filename correction to a deployed environment. If the former `20260917040000` version is already recorded, reconcile it with the renamed INFRA-09 file using a reviewed migration-history procedure; do not edit production migration history by hand.
3. Apply all migrations from a clean database and record every migration version and checksum.
4. Restore a representative backup into a second disposable database and apply the upgrade sequence.
5. Run `backend/scripts/certify-commercial-rls.ts` with real service, authenticated, support and tenant identities.
6. Run adversarial tenant-isolation tests for both database-backed API paths and direct Supabase access.
7. Run concurrent payment, refund, renewal, invitation, evidence-completion and notification-acknowledgement tests.
8. Test restore from backup and verify record counts, tenant ownership, ledger balances and audit-chain continuity.

**Status:** migration filename integrity is statically corrected; database runtime certification remains pending.
