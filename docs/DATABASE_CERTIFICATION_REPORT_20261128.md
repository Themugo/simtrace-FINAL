# Database Certification Report — 28 November 2026

## Inventory

| System | Project use identified | Runtime availability |
|---|---|---|
| PostgreSQL / Supabase | Canonical users, organizations, commercial ledger, plans, invoices, payments, audit and RLS migrations | Not available |
| MongoDB / Mongoose | Application-domain documents and existing modular backend persistence | Not available |
| Redis | Worker/queue infrastructure (BullMQ and Redis clients) | Not available |

## Migration inventory

11 SQL migration files were found under `supabase/migrations/`. All filenames use a 14-digit version prefix and all versions are unique. The migrations cover the canonical PostgreSQL schema, persistence hardening, index correction, resilience, security/compliance, operations governance, application workflow extensions, intelligence, and commercial operations/runtime/final completion.

The commercial runtime migration statically enables RLS on the new commercial plan-version, support-access, webhook-inbox, settlement-row, dunning-attempt and credit-note-approval tables. RLS being enabled in source is not proof that the deployed policies, service-role bypasses, grants, and tenant checks behave correctly.

## Certification not performed

No PostgreSQL server/client, MongoDB server, Redis service, Docker, or test identity set was available. Therefore none of the following was executed:
- clean migration install;
- upgrade from a representative existing database;
- schema diff or data-preservation verification;
- RLS tests using separate database identities;
- SELECT/INSERT/UPDATE/DELETE adversarial tenant-isolation tests;
- privileged/support/institution/family role matrix;
- concurrent callbacks/refunds/renewals/invitations/evidence completion;
- transaction timeout, deadlock, partial migration or worker-crash recovery;
- backup restore and rollback rehearsal.

## Required next execution

1. Provision disposable PostgreSQL matching the deployed Supabase/PostgreSQL version, MongoDB replica set, and Redis.
2. Apply all migrations from a clean database and capture logs/schema inventory.
3. Restore a sanitized representative dataset into a separate upgrade database; run migrations and compare row counts, ownership, money values, references and constraints.
4. Test RLS with tenant A, tenant B, family, institution, support, platform admin and service-role identities.
5. Run adversarial CRUD tests for every sensitive table and API resource.
6. Run concurrency and failure injection tests; verify idempotency, row locks and transaction rollback.
7. Verify backups and restore to a clean instance.
8. Record exact database versions, migration checksums and test evidence.

**Certification status:** static review only; runtime certification pending.
