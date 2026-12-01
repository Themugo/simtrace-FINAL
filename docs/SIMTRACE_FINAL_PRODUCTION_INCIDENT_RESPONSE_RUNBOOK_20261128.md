# SIMTRACE Final Production Incident Response Runbook

## Activation

Use this runbook for suspected account compromise, unauthorized access, location disclosure, evidence exposure, tenant isolation failure, provider callback abuse, payment integrity incident, data corruption, notification leak or service outage.

## Immediate containment

1. Page the incident commander and security lead; record incident ID, start time, affected systems and decision owner.
2. Disable the affected provider or feature flag. For payment integrity incidents, set `COMMERCIAL_LIVE_PAYMENTS_ENABLED=false` and stop payment initiation without deleting webhook inbox evidence.
3. Revoke compromised sessions, API credentials and provider secrets using the secret manager. Preserve key-version and rotation evidence.
4. Suspend the affected account, token, organization membership, integration or worker where scoped containment is possible.
5. Stop unauthorized location/evidence/background processing and revoke the relevant consent or access grant.
6. Preserve immutable audit events, raw webhook evidence, file hashes, relevant logs and database snapshots with chain of custody.

## Investigation

- Establish timeline and attack path.
- Identify data subjects, tenants, records, locations, evidence files, payment attempts and provider events affected.
- Distinguish provider accepted, device delivered, opened and acknowledged notification states.
- Reconcile payment and refund state against provider records; do not infer financial success from client redirects or UI state.
- Assess confidentiality, integrity and availability impact, including cross-border processors.

## Notification and regulatory assessment

The privacy/legal lead determines applicable notification duties and timelines under Kenyan law and other relevant jurisdictions. Do not make a legal notification determination solely from engineering assumptions. Record regulator, customer, provider and law-enforcement communications and approvals.

## Recovery

- Rotate secrets and validate callback signing keys.
- Restore from known-good backups where required.
- Re-run tenant isolation, authorization and financial ledger integrity checks.
- Replay only idempotent, verified events through controlled recovery procedures.
- Do not replay uncertain payment/refund actions blindly; reconcile with provider first.

## Closure

Document root cause, scope, data subjects, containment, evidence, recovery, notifications, corrective actions, owners, deadlines and independent review. Close only after the security lead and business owner approve.
