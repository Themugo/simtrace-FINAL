# SIMTRACE Final Production Backup and Recovery Runbook

## Backup policy to approve

The production owner must approve RPO/RTO, retention, encryption, residency, key custody and restore-test frequency before go-live. This checkpoint does not invent those business values.

## Systems

- MongoDB operational data: users, devices, family safety, evidence metadata, institutional records, notifications and AI execution/review records.
- PostgreSQL commercial ledgers: organizations/memberships, plans/subscriptions, invoices, payment attempts/events, refunds, credit notes, settlement evidence, revenue and accounting exports.
- Private object storage: evidence files and financial documents; storage bucket versioning and retention must be configured separately.
- Redis/queues: operational queue state; durable source records must remain in MongoDB/PostgreSQL and workers must be safely restartable.

## Backup procedure

1. Verify database health and replication before starting.
2. Use provider-native consistent backup/snapshot mechanisms for MongoDB and PostgreSQL.
3. Capture object-storage version/manifest and integrity metadata.
4. Encrypt backups with managed keys and restrict restore permissions.
5. Record snapshot IDs, timestamps, retention expiry, operator and verification result.
6. Store a separate copy in the approved recovery region only after cross-border transfer safeguards are reviewed.

## Restore procedure

1. Declare incident and choose the recovery point approved by the incident commander.
2. Restore MongoDB and PostgreSQL into isolated recovery environments.
3. Restore private object references and verify hashes/permissions.
4. Verify migration versions and schema compatibility.
5. Verify tenant ownership, foreign keys, invoice/payment/refund balances and audit-chain continuity.
6. Run application health, authorization, location consent, evidence quarantine, notification and commercial smoke tests.
7. Reconcile provider events and settlement statements from the recovery point forward before reopening payment processing.
8. Obtain business/security approval before traffic cutover.

## Mandatory restore tests

Run a scheduled restore exercise in a non-production environment. Record duration, data-loss window, record counts, ledger balance checks, evidence hash checks, tenant isolation and defects. No restore test was executed in this checkpoint because database/object-storage credentials and services were unavailable.
