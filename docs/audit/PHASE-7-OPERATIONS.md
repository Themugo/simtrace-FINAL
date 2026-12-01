# SIMTRACE Phase 7 — Evidence infrastructure operations

## Local disposable infrastructure

From the repository root, run `docker compose -f docker-compose.phase7.yml up -d`. The stack provisions a single-node MongoDB `rs0` replica set, private MinIO bucket and ClamAV daemon. This is a local integration environment only; the default credentials are public development examples and must never be used in production.

For a backend process running on the host, configure:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/simtrace?replicaSet=rs0&directConnection=true
EVIDENCE_S3_ENDPOINT=http://127.0.0.1:9000
EVIDENCE_S3_REGION=us-east-1
EVIDENCE_S3_BUCKET=simtrace-evidence
EVIDENCE_S3_ACCESS_KEY_ID=simtrace-dev
EVIDENCE_S3_SECRET_ACCESS_KEY=simtrace-dev-password-change
EVIDENCE_S3_FORCE_PATH_STYLE=true
EVIDENCE_SCANNER_PROVIDER=clamav
EVIDENCE_CLAMAV_HOST=127.0.0.1
EVIDENCE_CLAMAV_PORT=3310
```

Install backend dependencies, run `npm run migrate:phase6-evidence`, then run `node scripts/phase7-replica-set-check.mjs` from `backend/` with the replica-set URI. The migration is non-destructive but must first be rehearsed against a disposable database and backed up before staging/production use.

## Provider behavior

The S3 adapter issues short-lived signed PUT and GET URLs, keeps object keys server-generated, streams object bytes for SHA-256 verification, and deletes through authenticated S3 REST requests. Health checks perform a temporary write and delete to check effective permissions. The scanner uses ClamAV's `zINSTREAM` protocol and sends bytes from private object storage directly to the daemon. Scanner timeout, malformed response and daemon outage are fail-closed.

ClamAV must complete its initial signature database update before the scanner is considered ready. The application does not mark evidence available until a clean ClamAV result is received.

## EICAR safe test

Use the standard EICAR anti-malware test string only in an isolated disposable environment. Create the test file locally and upload it through the normal evidence flow. Expected result: ClamAV reports `FOUND`, the evidence status becomes `rejected`, and normal download/manifest endpoints refuse it. Do not store real malware samples.

## Production onboarding

Create a dedicated private bucket and least-privilege service identity. Set the endpoint, region, bucket, access key and secret in the deployment secret manager. Enforce TLS, encryption at rest, versioning/object-lock policy as required by the retention/legal policy, access logging and lifecycle controls. Do not grant public access. Configure a dedicated ClamAV service on a private network; do not expose TCP 3310 to the public internet. Set the service health and update monitoring.

The local stack is not evidence of production onboarding. Production certification requires successful live provider connectivity, bucket policy review, malware signature update checks, backup/restore exercise, replica-set transaction tests and browser tests in the target deployment.

## MongoDB replica-set requirement

Custody operations use MongoDB transactions and majority write concern. A standalone MongoDB server is not sufficient. The included local replica set is single-node and is for integration tests only; production should use a managed or properly operated multi-member replica set with backups, monitoring and tested failover.

## Retention safety

The retention job is dry-run by default. `--execute` first atomically claims the device and evidence in a MongoDB transaction: it checks for active disputes, locks the device using `evidenceRetentionClaimId`, and changes the evidence to `retention_pending`. Dispute creation must atomically acquire the same device without an existing retention lock, while legal-hold updates conflict with the evidence claim transaction. After the claim, the script records evaluation, deletes the private object, records confirmed disposal and clears the device lock. Failed claims retain both the evidence pending state and device lock for manual reconciliation.

## Required environment protections

Never commit `.env`, provider credentials or Ed25519 private signing keys. Production storage and scanner credentials must be separate from local development. The application must remain fail-closed if either provider is unavailable.
