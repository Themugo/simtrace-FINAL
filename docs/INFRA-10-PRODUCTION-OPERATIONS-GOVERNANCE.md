# INFRA-10 — Production Operations & Governance

## Objective
Establish a controlled production operating model for SimTrace. This phase governs configuration, releases, database changes, incidents, backups, credentials, access, audit retention, SLOs and change control. It does not add product features or Sentinel integration.

## Control model

| Area | Control | Evidence | Owner |
|---|---|---|---|
| Configuration | Environment template + secret-manager references; no secrets in source | `config/production.env.template`, deployment config | Platform |
| Release identity | Version, immutable commit SHA, build ID and UTC build timestamp | `/api/health` release metadata | Release owner |
| Deployment governance | Staging validation before production; approved change reference | `deployment_releases` | Release owner |
| DB migrations | Ordered SQL, checksum verification, advisory lock, transactional application | `schema_migrations` | Database owner |
| Runbooks | Standard startup, rollback, restore, degraded-mode procedures | `docs/infra10/` | Operations |
| Incident response | Severity, roles, containment, evidence preservation, recovery and post-incident review | incident record | Incident commander |
| Backup retention | 90-day operational snapshot target; restore testing required | backup/restore logs | Database owner |
| Secret rotation | Inventory, staged replacement, validation, revocation and evidence | rotation record | Security |
| Access review | Periodic review of organization and privileged access | `access_reviews`, `privileged_account_reviews` | Security |
| Audit retention | 2,555 days (7 years) target; archive before deletion; preserve chain | `retention_policies`, archive manifest | Compliance |
| SLOs | Availability, readiness, latency, queue and recovery objectives | metrics/incident reports | SRE/Operations |
| Change control | Low/medium/high/emergency paths with validation and rollback plan | `production_changes` | Change owner |

## Centralized configuration

1. Runtime configuration is supplied by the deployment environment or approved secret manager.
2. `config/production.env.template` is a schema/template, not a credential store.
3. Secrets must never be committed to Git, placed in frontend bundles, or written to application logs.
4. Non-secret operational settings use explicit environment variables with safe defaults; production security requirements remain enforced by `environment.ts`.
5. Any configuration change that can alter security, data integrity, availability or external connectivity is treated as a production change.

## Deployment/version governance

Every production deployment must have:
- release version;
- immutable Git commit SHA;
- CI build identifier;
- build timestamp;
- approved change reference;
- successful staging gate;
- migration result;
- health/readiness verification;
- rollback target identified.

Do not use `latest` as an immutable rollback reference. Roll back to a known commit/build artifact.

## Database migration governance

The existing migration runner:
- sorts migrations by filename;
- serializes runners with a PostgreSQL advisory lock;
- records SHA-256 checksums;
- refuses a changed checksum after application;
- applies each migration transactionally.

Production rules:
1. Never edit an already-applied migration.
2. Add a new timestamped migration for every schema change.
3. Test forward migration and rollback/recovery procedure in staging.
4. For destructive changes, use an expand → migrate → contract sequence.
5. Record migration output with the release/change reference.

## Operational runbooks

See:
- `docs/infra10/RELEASE-CHECKLIST.md`
- `docs/infra10/INCIDENT-RESPONSE.md`
- `docs/infra10/BACKUP-RETENTION.md`
- `docs/infra10/SECRET-ROTATION.md`
- `docs/infra10/ACCESS-REVIEW.md`
- `docs/infra10/CHANGE-CONTROL.md`
- `docs/infra10/DB-MIGRATION.md`
- `docs/infra10/ROLLBACK.md`

## Incident response

Use a single incident record containing UTC timestamps, severity, affected service/data scope, commander, actions, evidence, communications, recovery verification and follow-up actions. Preserve audit and evidence records; do not disable security controls merely to make an incident disappear.

## Backup and disaster recovery

Backups are separate from live PostgreSQL storage. Encryption, access control and restore testing are mandatory. A backup that has never been restored successfully is not treated as a verified recovery point.

The existing INFRA-08 backup/restore scripts remain authoritative for execution. INFRA-10 adds retention and evidence requirements around them.

## Key and secret rotation

Maintain an inventory of every production credential and its owner. Rotation must support overlap where the provider allows it: create new credential → deploy/validate → revoke old credential → verify no residual use. Emergency rotation skips normal scheduling but still requires an incident/change record.

## Access reviews and privileged lifecycle

Review access at least quarterly and whenever a privileged user changes role or leaves. Default lifecycle:
`request → approve → provision → monitor → review → reduce/revoke`.

Privileged access must be attributable to a named account; shared administrator credentials are prohibited.

## Audit retention and integrity

The INFRA-09 audit hash chain remains authoritative. The default target in this phase is seven years for audit events. Before any deletion, records must be archived using an approved process and the archive manifest retained. Never perform an untracked bulk delete against `audit_events`.

## Service-level objectives

Initial production targets:

| SLO | Target | Measurement |
|---|---:|---|
| API availability | ≥ 99.9% monthly | successful API requests excluding planned maintenance |
| Readiness availability | ≥ 99.9% monthly | `/api/ready` 200 responses |
| API latency | p95 < 750 ms | request metrics, excluding long-running async work |
| Background queue success | ≥ 99.5% | completed jobs / attempted jobs, excluding cancelled jobs |
| Recovery point objective | ≤ 24 h | latest verified backup |
| Recovery time objective | ≤ 4 h | restore/recovery drill |

These are operating targets, not a claim of achieved performance. They must be measured in production and reviewed monthly.

## Production change control

- **Low:** reversible configuration/non-data-risk change; peer review + automated gates.
- **Medium:** service/schema change with bounded blast radius; explicit approval + staging verification.
- **High:** security, data integrity, destructive schema or major availability risk; change owner + second approver + rollback/recovery rehearsal.
- **Emergency:** active outage/security/data-integrity risk; incident commander authorizes immediate mitigation, followed by retrospective documentation.

## Final release gate

A release is ready only when the checklist is complete and evidence is attached. A static PASS from the repository gate does not certify a live environment. Live certification requires actual production/staging credentials, dependencies, deployment access and observed results.
