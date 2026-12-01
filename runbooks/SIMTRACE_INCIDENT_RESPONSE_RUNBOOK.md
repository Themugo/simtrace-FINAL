# SIMTRACE Incident Response Runbook

## Scope

Security/privacy incidents, unauthorized location/evidence access, suspected account takeover, provider callback abuse, payment/reversal mismatch, database compromise, notification delivery failure, lost encryption keys and service outage.

## Immediate actions

1. Declare incident severity and assign incident commander.
2. Preserve relevant application, API, database, queue, storage and provider logs.
3. Protect people first: disable unsafe location-sharing scopes or access grants where appropriate; do not silently broaden access.
4. Disable affected provider integration or payment method if integrity is uncertain. Keep `COMMERCIAL_LIVE_PAYMENTS_ENABLED=false` unless a separately approved production environment is already operating.
5. Revoke compromised credentials/tokens and rotate secrets through the approved secret manager.
6. Preserve evidence custody and hashes; restrict access to authorized responders.
7. Assess affected data subjects, children, institutions and counterparties.
8. Engage legal/privacy professionals to determine applicable notification and regulator/data-subject obligations and timelines.
9. Communicate only verified facts; do not promise restoration or delivery before confirmation.
10. Recover from known-good backups and verify tenant isolation before reopening affected functions.

## Payment incident specifics

- Freeze payment initiation for the affected provider when callback authenticity or settlement is uncertain.
- Do not manually mark an invoice paid based solely on screenshots, client redirects or unsupported callback claims.
- Preserve provider event IDs, callback payload hashes, settlement statements and reconciliation exceptions.
- Keep refunds in processing/unverified state until provider evidence matches exact amount, currency and original transaction reference.

## Closure

Document timeline, scope, root cause, containment, data impact, notifications/approvals, recovery evidence, corrective actions and independent retest. No incident-response drill was executed in this checkpoint.
