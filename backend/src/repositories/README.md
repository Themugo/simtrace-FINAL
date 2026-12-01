# Canonical repository/domain layer

The repository layer is the only persistence boundary for the canonical backend. Controllers, services, jobs and websocket handlers must depend on repository interfaces/implementations rather than database models.

## Domains

- Organization / tenancy
- User / memberships
- Roles / permissions
- Cases / case members
- Investigations
- Evidence / versions / custody
- Devices / SIMs / assignments
- Telecom operators / records
- Locations / observations
- Intelligence entities / relationships / events
- Risk / anomalies / recommendations / AI logs
- Alerts / reviews
- Reports / templates
- Subscriptions / entitlements
- Audit
- Notifications / system events / user presence

## Rules

1. Every tenant-owned operation receives `organizationId` from authenticated server context.
2. Repository SQL is parameterized; no caller-provided SQL fragments are accepted.
3. Reads that can expose sensitive data are explicitly organization-scoped.
4. Domain services should not import Mongoose models or `pg` directly.
5. Evidence bytes are not stored in PostgreSQL; repositories persist metadata, hashes and object-storage references.
6. Transactions belong in repositories when multiple writes must commit atomically.
7. MongoDB is not a runtime dependency of the canonical backend; migration code is the only allowed Mongo boundary.
