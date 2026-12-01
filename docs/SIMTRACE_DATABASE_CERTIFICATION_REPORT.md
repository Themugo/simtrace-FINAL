# SIMTRACE Database Certification Report — 28 November 2026

## Inventory

| System | Identified role | Runtime status |
|---|---|---|
| PostgreSQL / Supabase | Canonical identity, organizations, subscriptions, commercial ledger, audit and RLS migrations | No server/client available |
| MongoDB / Mongoose | Existing application-domain persistence and modular backend models | No server/client available |
| Redis | Queue/worker infrastructure, including BullMQ/Redis clients | No server available |

## Migration inventory

There are 11 SQL migrations under `supabase/migrations/`. Each filename has a 14-digit version prefix and versions are unique. Full machine-readable inventory: `docs/evidence/final-readiness-migration-inventory-20261128.json`.

## Runtime certification blocked

The environment does not contain Docker, `psql`, `pg_isready`, `mongod`, `mongosh` or `redis-server`. No database URLs were configured. Therefore the following were not run:

- clean PostgreSQL migration install or representative upgrade;
- migration repeatability, schema diff or data preservation;
- RLS and grants using separate database identities;
- adversarial tenant CRUD tests across users, devices, family, location, evidence, institutions, AI, notifications and billing;
- concurrent callback/refund/renewal/evidence operations;
- transaction rollback and worker restart/failure injection;
- actual backup and restore with consistency and RPO/RTO measurements.

Static migration inventory and source review do not certify deployed RLS behavior. No migrations were applied.

## Required next steps

Provision disposable PostgreSQL, MongoDB and Redis services; use a clean isolated database; apply all migrations; seed two tenants with role-separated identities; execute tenant-denial and concurrency tests; take and restore a backup; preserve database logs, query assertions and restore timing. Do not run the certification against production customer data.
