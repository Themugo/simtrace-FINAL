# SIMTRACE Backup and Recovery Runbook

## Certification status

Backup/restore has **not** been executed because PostgreSQL, MongoDB, Redis and Docker are unavailable in this environment. Do not represent the platform as disaster-recovery certified.

## Required recovery design

- Inventory PostgreSQL/Supabase, MongoDB and Redis data, backups, storage objects and encryption keys.
- Define business-approved RPO/RTO for each service.
- Use encrypted backups with restricted access and independent retention.
- Back up object storage/evidence metadata and verify integrity hashes.
- Back up and securely escrow required encryption/key material separately from data.
- Define consistent backup windows and database-specific recovery procedures.
- Monitor backup age, completion and restore-test status.

## Required restore exercise

1. Provision an isolated recovery environment.
2. Restore database backups and required object-storage evidence.
3. Restore secrets/configuration through the approved secret manager; never put secrets in the backup archive.
4. Apply documented recovery/migration steps.
5. Verify row counts, foreign keys, tenant boundaries, file hashes and application health.
6. Measure actual recovery time and data-loss window.
7. Record evidence, discrepancies and corrective actions.
8. Destroy or securely retain the isolated environment according to policy.

No recovery metrics should be published until this exercise is completed.
