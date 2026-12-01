# Incident response runbook

## Severity
- SEV-1 Critical: confirmed/likely data exposure, cross-tenant access, child/location/evidence compromise, broad outage or integrity loss.
- SEV-2 High: major service degradation, authentication outage, sustained queue/notification failure or failed release affecting users.
- SEV-3 Medium: isolated feature/provider failure with workaround and no evidence of data compromise.
- SEV-4 Low: minor defect or operational request.

## Roles
Incident commander coordinates decisions and timeline; technical lead investigates and contains; security/privacy lead assesses exposure and evidence; communications owner handles approved notices; business owner authorizes customer-impacting decisions. In a small team, name primary and deputy for each role before launch.

## Universal response
1. Detect, page and acknowledge; open incident record.
2. Classify severity and identify affected environments, tenants and data categories.
3. Contain: disable affected feature/credential, isolate service, revoke sessions or stop writes as appropriate.
4. Preserve logs, audit events, image digests and relevant evidence; do not copy secrets or raw location data into tickets.
5. Investigate timeline, root cause, scope, integrity and possible data-subject impact.
6. Recover from known-good release or verified backup; validate security and functional journeys.
7. Communicate through approved channels and follow applicable legal notification timelines.
8. Close only after owner acceptance, monitoring stable and follow-up actions assigned.
9. Conduct blameless post-incident review with corrective actions and due dates.

## Scenario playbooks
- API outage: confirm edge/backend health, recent deploy, dependency reachability; rollback stateless image if safe.
- Database outage: stop risky writes, check provider/replication, use DR plan; do not promote unverified replica.
- Redis outage: identify cache vs durable queue usage; fail closed where security/rate-limit semantics require it; restore/replay idempotently.
- Failed deployment/migration: halt rollout, preserve logs, check schema compatibility, rollback app or forward-fix.
- Security/account compromise: revoke sessions/tokens, rotate credentials, disable compromised principal, review audit trail.
- Data breach: contain access, preserve evidence, engage privacy/legal lead immediately, assess ODPC/data-subject notification obligations.
- Notification failure/backlog: pause unsafe retries, inspect provider status, replay idempotently and reconcile delivery receipts.
- Mobile release failure: halt staged rollout, restore prior store/build release where supported, document affected versions.
- Backup/restore failure: treat as SEV-1/2 depending on recoverability; protect remaining copies and engage storage provider.
- Payment callback failure: keep live processing disabled; verify signature, idempotency and ledger state; never manually mark paid without authoritative reconciliation.
