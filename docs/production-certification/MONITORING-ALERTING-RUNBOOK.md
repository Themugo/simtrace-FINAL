# Monitoring and alerting runbook

## Required signals
- API availability, request rate, p50/p95/p99 latency, 4xx/5xx rates.
- Authentication and authorization denials (aggregate only; never log credentials/tokens).
- MongoDB/PostgreSQL health, query latency, pool saturation and replication lag.
- Redis availability, queue depth, oldest-job age, retries and dead-letter count.
- Worker heartbeats, notification outcomes, storage errors and external provider health.
- CPU, memory, disk, container restarts, TLS expiry and backup age.
- Release version, deploy events and migration status.

## Suggested initial alert policy (tune against measured baseline)
- Critical: API/readiness down for 2 consecutive probes; DB unavailable; data-integrity alarm; unauthorized access anomaly; backup failure beyond one scheduled cycle.
- High: 5xx > 5% for 5 minutes; p95 latency > 2 seconds for 10 minutes; queue oldest age > 5 minutes; disk > 80%; worker heartbeat missing for 3 intervals.
- Medium: certificate expiry < 30 days; DB pool > 80%; repeated provider/notification failures; backup age exceeds the approved RPO.
- Every alert must identify severity, service, environment, owner, runbook, first-seen time and resolution.

## Response
1. Acknowledge and assign incident commander.
2. Confirm signal using independent health and logs.
3. Contain safely; preserve audit records and avoid exposing PII/location/evidence.
4. Follow the matching incident runbook.
5. Verify recovery with user-journey probes and telemetry.
6. Record timeline, root cause, data impact and follow-up actions.

## Dashboard panels
Application/API; infrastructure; database; workers/queues; notifications/providers; security events; deployment/release history. Label unavailable telemetry as unavailable, never as zero.
