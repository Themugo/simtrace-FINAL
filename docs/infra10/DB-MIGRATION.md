# Database Migration Runbook

1. Review the new timestamped migration.
2. Confirm no already-applied migration was edited.
3. Validate SQL against the staging schema.
4. Take/verify a current backup before a high-risk migration.
5. Run `npm run db:migrate` from `backend` with the target PostgreSQL URL.
6. Confirm the migration is recorded in `schema_migrations` with its checksum.
7. Re-run the migration command to verify it is idempotently skipped.
8. Run application smoke tests.
9. Monitor errors and database health.
10. Record the migration and release reference.

For destructive changes, use expand → backfill/migrate → verify → contract. Do not rely on an application rollback to reverse an irreversible data mutation.
