# Backup Retention Policy

## Targets
- PostgreSQL operational backup/snapshot retention: **90 days**.
- Recovery point objective: **≤ 24 hours**.
- Recovery time objective: **≤ 4 hours**.
- At least one restore drill is required per quarter and after material recovery architecture changes.

## Rules
- Backups must be access-controlled and encrypted in transit and at rest where supported.
- Keep backup credentials separate from application credentials.
- Record backup timestamp, source environment, storage location/reference and verification result.
- Do not treat a failed or untested backup as a valid recovery point.
- Before deleting old backups, confirm the retention window and any legal/contractual hold.
- Restore tests must use isolated infrastructure and must not overwrite production.

The INFRA-08 scripts remain the execution mechanism; this document defines governance around them.
