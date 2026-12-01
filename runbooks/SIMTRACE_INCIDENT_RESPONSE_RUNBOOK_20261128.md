# SIMTRACE Incident Response Runbook

## Severity guide

- **SEV-1:** unauthorized location/evidence access, tenant boundary breach, financial integrity compromise, production payment compromise, leaked signing/provider secret, or loss of critical audit evidence.
- **SEV-2:** provider callback/reconciliation failure, widespread authentication failure, queue outage affecting safety alerts, evidence scanner outage, or material notification failure.
- **SEV-3:** isolated user workflow failure, non-critical UI issue, delayed non-sensitive notification.

## Immediate containment

1. Declare incident owner and preserve timeline.
2. Disable affected integration or feature using server-side gates.
3. For suspected payment compromise, keep `COMMERCIAL_LIVE_PAYMENTS_ENABLED=false`; pause provider initiation and preserve callback inbox.
4. For location/evidence privacy issue, revoke affected grants/tokens, disable affected access paths and preserve audit evidence.
5. For compromised credentials, revoke/rotate through provider console/secret manager; do not paste secrets into chat, logs or tickets.
6. Preserve logs, request IDs, webhook event IDs, database audit rows and object hashes.
7. Do not delete, rewrite or backdate evidence or financial history.

## Investigation

- Determine affected tenants, users, devices, time range and data classes.
- Establish whether access was successful or merely attempted.
- Correlate API request, authenticated principal, organization context, database transaction, worker event and provider event.
- For payments, compare provider event/transaction, payment attempt, invoice, refund/reversal and settlement statement.
- For evidence, inspect object custody, hash, scanner status and download audit.
- For push alerts, distinguish queue, provider ticket/receipt, device delivery and acknowledgement.

## Recovery and notification

- Apply least-privilege containment and verified remediation.
- Retest with negative cross-tenant and revoked-access cases.
- Restore service gradually after incident owner approval.
- Engage counsel/DPO and follow applicable notification duties and timelines; do not assume a notification threshold without professional assessment.
- Record root cause, impact, evidence, corrective action, retest and approval.

## Post-incident

- Complete incident report and audit trail.
- Rotate relevant secrets and review access.
- Add regression tests and monitoring.
- Update risk register, runbooks and customer communication.
