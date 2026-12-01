# Backup and disaster recovery runbook

## Policy decisions required before launch
Set business-approved RPO/RTO from real workload and provider capabilities. The existing DR plan states RTO 15 minutes and RPO 5 minutes, but these are targets only and have not been demonstrated. Do not publish them as achieved service objectives.

## Backup controls
- MongoDB: encrypted consistent snapshot or supported dump plus oplog/PITR strategy; include replica-set metadata and indexes.
- PostgreSQL: encrypted base backup plus WAL/PITR; verify retention and TLS-protected transfer.
- Redis: treat as rebuildable cache unless durable queues/session data are explicitly stored; if queues are durable, enable and test AOF/persistence and backup.
- Evidence/object storage: versioning, encryption, retention/legal hold as approved, independent/off-site copy.
- Configuration: export non-secret config; secrets remain in secret manager with tested recovery/rotation process.
- Restrict backup writers/readers, enable immutability where supported, alert on missed jobs, and periodically verify checksums.

## Restore drill (must be performed in isolated environment)
1. Record source service, snapshot ID, timestamp, encryption key version and target.
2. Restore to isolated network/credentials; never overwrite production during a drill.
3. Restore MongoDB and PostgreSQL to compatible versions; replay logs to target point.
4. Restore object references/files and verify hashes/metadata.
5. Reapply application configuration from secret manager.
6. Run integrity checks, migrations/status checks and application smoke tests.
7. Measure elapsed restore time and latest recoverable transaction; calculate actual RTO/RPO.
8. Record operator, commands, logs, counts, checksums and deviations.
9. Destroy isolated data securely after approval.

## Recovery scenarios
- DB corruption/deletion: stop writes, preserve evidence, restore isolated copy, reconcile point-in-time, cut over only after owner approval.
- Failed migration: stop rollout; use backward-compatible app rollback or rehearsed forward migration; restore only if integrity requires it.
- App/container failure: redeploy last approved image digest.
- Redis loss: rebuild cache; restore durable queue state if used; verify idempotent replay.
- Object storage outage: fail closed on evidence access; recover versioned replica and verify object hashes.
- Credential compromise: revoke/rotate credentials, invalidate sessions/tokens, review access logs and redeploy.
- Region loss: activate independently provisioned recovery region and verified backups; update DNS only after readiness tests.

**Current execution status:** no actual backup or restore was run; RPO/RTO remain unproven.
