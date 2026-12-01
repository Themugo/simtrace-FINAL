# Cutover status

Implemented in this release artifact:
- Canonical PostgreSQL/Supabase relational schema and indexes.
- PostGIS support for locations.
- PostgreSQL pool/health module.
- Repository contracts for canonical domains.
- Mongo → PostgreSQL mapping specification.
- Non-destructive reconciliation contract.
- Explicit `DATABASE_DRIVER=postgres|mongo` configuration gate.

Not certified yet:
- Full dependency installation/build (must run in Node 22 environment with network access).
- Complete controller/service replacement of every Mongoose call.
- Production Supabase connectivity.
- Real Mongo export/import and row-level reconciliation.
- Staging API/E2E/security/load validation.

MongoDB must remain available until those gates pass.
