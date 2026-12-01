# INFRA-10 Production Release Checklist

## Before merge
- [ ] Change has an approved change reference.
- [ ] Scope contains no unrelated product feature work.
- [ ] Code review completed.
- [ ] No secrets or credentials committed.
- [ ] Unit/integration tests pass in Node 22.x.
- [ ] Security regression gate passes.
- [ ] INFRA-10 operations/governance validator passes.

## Staging
- [ ] Build artifact created and identified by immutable commit SHA/build ID.
- [ ] PostgreSQL connectivity verified.
- [ ] Redis connectivity verified.
- [ ] Migrations applied successfully.
- [ ] Migration rerun/checksum protection verified.
- [ ] `/api/health` verified.
- [ ] `/api/ready` verified.
- [ ] Authenticated API smoke test passes.
- [ ] Tenant/RLS isolation test passes.
- [ ] Backup exists and restore procedure is available.
- [ ] Rollback target is known.

## Production approval
- [ ] Required approvers signed off.
- [ ] Incident/change communication window confirmed.
- [ ] Monitoring/alerting available.
- [ ] Backup freshness verified.
- [ ] Secrets are current and rotation ownership is known.
- [ ] Database migration risk reviewed.

## Deployment
- [ ] Deploy exact artifact/commit; do not deploy a moving tag.
- [ ] Apply migrations through the governed runner.
- [ ] Verify health/readiness.
- [ ] Verify critical authenticated API paths.
- [ ] Observe error rate, latency and queue health.
- [ ] Record deployment metadata.

## Acceptance
- [ ] No unexplained 5xx increase.
- [ ] No queue backlog growth beyond operating threshold.
- [ ] No tenant-isolation/security regression.
- [ ] Audit events continue to be written and chain verification remains available.
- [ ] Release marked deployed.

## Rollback trigger examples
- [ ] Sustained readiness failure.
- [ ] Data integrity or tenant-isolation defect.
- [ ] Material security regression.
- [ ] Critical API failure without a safe forward fix.
- [ ] Queue/worker failure causing unacceptable operational impact.

## Evidence
Attach build ID, commit SHA, migration output, smoke-test output, health/readiness output, approvals and any rollback/incident reference.
