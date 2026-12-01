# Stage 1 Migration, Rollback, Backup and Recovery Runbook

## Status
Preparation only. No source or authority production database was connected or changed.

## Preconditions for an authorized rehearsal
- Written authority approval for a non-production migration rehearsal.
- Authority-controlled test database and object storage.
- Authority-controlled test KMS keys.
- Synthetic or institution-approved test fixtures only.
- Source and target schema versions recorded.
- Named authority migration owner and independent verifier.
- Approved secure transfer path.
- Confirmed restore point before any rehearsal.

## Migration execution outline
1. Freeze and record source schema/version.
2. Generate source collection inventory and indexes.
3. Export using a least-privilege, time-limited migration identity in the authority-approved environment.
4. Encrypt transfer using authority-approved key material.
5. Import into authority test database preserving canonical IDs.
6. Rebuild indexes and verify unique constraints.
7. Compare source/target counts and deterministic per-record digests.
8. Reconcile references, including canonical Device and LostDeviceReport integration references.
9. Verify evidence object digests and custody chain heads.
10. Run application repository and authorization tests.
11. Produce signed reconciliation report.
12. Obtain independent acceptance before considering production cutover.

## Rollback
- Do not delete or mutate source records during rehearsal.
- Stop authority test application writes.
- Preserve target logs and migration manifest for diagnosis.
- Restore target test database and object storage to the pre-rehearsal snapshot.
- Verify restore counts and digests.
- Record failed migration and unresolved records.
- Production rollback must be authority-directed and use the authority's approved recovery plan.

## Backup
- Authority creates backup identity and storage location.
- Database and evidence backups are encrypted with authority-controlled keys.
- Backup identity is distinct from application runtime identity.
- Provider personnel have no backup bucket or decryption permissions.
- Retention and geographic replication are selected by the authority.
- Backup integrity checks are automated and logged into authority-controlled audit.

## Restore drill
1. Select an authority-approved non-production restore point.
2. Restore database and evidence objects into isolated recovery environment.
3. Restore or reauthorize key access through authority KMS recovery procedure.
4. Rebuild/verify indexes.
5. Verify canonical references and evidence digests.
6. Verify custody event chains.
7. Run authorization tests.
8. Measure actual recovery time and data-loss window.
9. Document exceptions and authority sign-off.

## RPO/RTO
No RPO or RTO is assumed. The authority must set values based on its operational classification and recovery requirements. Record measured values only after a completed drill.
