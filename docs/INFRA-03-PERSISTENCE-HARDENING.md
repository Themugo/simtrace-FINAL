# INFRA-03 — Persistence Boundary Hardening & Integration Validation

## Scope

INFRA-03 hardens the canonical PostgreSQL/Supabase persistence boundary established in INFRA-01 and consumed by INFRA-02.

This phase does **not** add new product features, expand public APIs, or integrate Sentinel.

## Delivered

- Strengthened RLS for organizations and users.
- Added authenticated read policies for global permission and subscription-plan catalogs.
- Added tenant-scoped RLS for role-permission links.
- Added repository-path indexes for memberships, case members, investigations, device/SIM assignments, alert reviews, report templates, and license entitlements.
- Hardened the migration runner with an advisory lock to serialize concurrent deploys.
- Preserved SHA-256 migration checksums and fail-fast behavior when an applied migration is modified.
- Added a database validation script that verifies canonical tables and RLS state when a PostgreSQL environment is available.

## Validation performed in this package

Static validation can be run without a database:

```bash
node scripts/internal/validate-infra03-static.mjs
```

Database validation, when `POSTGRES_URL` or `DATABASE_URL` points to the intended staging database:

```bash
node scripts/db/validate-infra03.mjs
```

Migrations:

```bash
node scripts/db/apply-migrations.mjs
```

A live staging database was not assumed or fabricated during package creation. Database integration status must be reported from an environment where the connection variables and Node 22 dependencies are actually available.

## Security boundary

- Browser/client access is controlled by Supabase Auth + PostgreSQL RLS.
- Backend service-role/database connections remain responsible for server-side authorization and explicit organization scoping.
- Sensitive records remain organization-scoped in repository queries.
- Evidence payload bytes remain outside PostgreSQL; PostgreSQL stores metadata, hashes, and object references.

## Exit criteria

INFRA-03 is ready for production acceptance only after the staging environment demonstrates:

1. All migrations apply cleanly from an empty database.
2. Re-running migrations is idempotent.
3. Modified applied migrations are rejected by checksum validation.
4. Two-organization RLS isolation tests pass for reads and writes.
5. Repository integration tests pass against PostgreSQL/Supabase.
6. Node 22 build/type-check and test suites pass.
7. No active service/controller/job/WebSocket persistence bypasses the repository boundary.

## Next phase

After staging acceptance, proceed to INFRA-04: application-wide integration validation and removal of the compatibility persistence facade. Public API expansion should remain after infrastructure acceptance.
