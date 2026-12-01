# Production Rollback Runbook

## Application rollback
1. Declare/attach the change record or incident.
2. Identify the last known-good immutable build/commit.
3. Confirm compatibility with the currently applied database schema.
4. Deploy the known-good artifact.
5. Verify `/api/health` and `/api/ready`.
6. Run critical authenticated smoke tests.
7. Observe errors, latency and queue health.
8. Record outcome.

## Database recovery
Do not automatically roll back schema/data with ad-hoc SQL. Use the approved migration strategy or the INFRA-08 restore procedure in isolated recovery infrastructure. Validate data integrity and application compatibility before production restoration.
