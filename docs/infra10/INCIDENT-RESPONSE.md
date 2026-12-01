# Incident Response Runbook

## 1. Declare
Record:
- UTC start time
- incident commander
- severity
- affected service/environment
- suspected scope
- change/release reference, if known

## 2. Stabilize
1. Stop the newest unsafe change if a release correlation is established.
2. Protect tenant isolation and evidence integrity.
3. Reduce traffic or disable a failing dependency only through approved controls.
4. Do not expose credentials or sensitive customer data in incident channels.

## 3. Diagnose
Check, in order:
1. `/api/health`
2. `/api/ready`
3. PostgreSQL connectivity/errors
4. Redis connectivity/queue backlog
5. application error rate/latency
6. recent deployment/change
7. audit/security signals

Preserve timestamps, request IDs, logs and relevant audit records.

## 4. Recover
Use the smallest reversible action first. If rollback is required, follow `ROLLBACK.md`. If database recovery is required, follow the INFRA-08 restore procedure and verify application compatibility before reopening traffic.

## 5. Verify
- health and readiness are stable;
- critical API smoke tests pass;
- queue processing recovers;
- audit events continue;
- tenant isolation remains intact;
- monitoring shows recovery for an observation window.

## 6. Close
Record impact, root cause or current best-known cause, timeline, recovery action, data/security impact, and corrective actions. High-severity incidents require a post-incident review.
