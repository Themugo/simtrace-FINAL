# SIMTRACE production deployment runbook

## Preconditions — stop if any are unmet
- Approved immutable Git tag/commit and SHA-256.
- Node 20.x and clean frozen install; all required CI gates green.
- Production images built, scanned, pinned by digest and smoke-tested in staging.
- Production secrets provisioned in the host secret manager; never in ZIP or shell history.
- MongoDB, PostgreSQL (TLS), Redis and private object storage provisioned and health-checked.
- Migrations rehearsed on a production-like restored copy; backup completed immediately before change.
- Monitoring, alert routes, on-call owner and rollback/forward-fix decision documented.
- Privacy/legal, child-data, provider and business-owner approvals recorded.
- `COMMERCIAL_LIVE_PAYMENTS_ENABLED=false`.

## Release
1. Freeze and tag the approved source commit; produce SBOM and image digests.
2. Verify the release manifest and required CI check run.
3. Confirm backup freshness and restore point; record backup identifiers.
4. Apply backward-compatible migrations using the approved migration identity.
5. Deploy backend/workers, wait for readiness, then deploy frontend/edge.
6. Run smoke tests: health/readiness, login, OTP, device registration/ownership, authorized lookup, notifications and role/tenant denial cases.
7. Check error rate, latency, queue age, DB connections, worker health and external dependencies.
8. Record operator, timestamps, image digests, migration IDs and test evidence.
9. Pilot only with explicitly authorized accounts and synthetic or approved data.

## Rollback / forward recovery
- Stop rollout on failed health, security, data-integrity or migration checks.
- Prefer rollback of stateless application images when schema compatibility is maintained.
- Do not automatically reverse destructive database migrations. Use the rehearsed forward-fix or restore plan.
- If integrity is uncertain, suspend writes, preserve logs/evidence, notify incident commander and restore only into an isolated target until verified.
- Re-run smoke tests and reconcile queued events before reopening traffic.

## Post-deployment
- Observe elevated telemetry continuously during the agreed pilot window.
- Verify no unexpected auth failures, cross-tenant access, queue backlog or callback settlement.
- Keep live payments disabled until the separate payment gate is approved.
