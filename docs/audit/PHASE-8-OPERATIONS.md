# SIMTRACE Phase 8 — Local infrastructure onboarding and certification runbook

## Scope and status

This runbook provisions a **local, disposable integration stack**: authenticated MongoDB 7 single-node replica set `rs0`, MinIO private S3-compatible bucket with a separate least-privilege application identity, and ClamAV. It is suitable for transaction-capability and provider integration testing. A single-node replica set is **not** high availability and does not certify elections, failover or multi-member majority durability.

Do not point this stack at production data. The Phase 8 runner and integration tests must use a disposable database. Never commit `.env.phase8`, cloud credentials or Ed25519 private keys.

## Prerequisites

- Docker Engine/Desktop with Compose v2.
- Node.js version compatible with the repository and dependencies installed in both root and `backend/` workspaces.
- PowerShell on Windows, or a shell capable of running Docker Compose.
- At least 4 GB available memory for MongoDB, MinIO and ClamAV; ClamAV's initial signature download can take time.

## Start on Windows

From the repository root:

```powershell
.\infra\phase8\setup-local.ps1
```

The script creates `.env.phase8` with random local-only credentials if it does not exist, then starts the stack. It does not rotate existing credentials or erase persistent volumes.

Equivalent manual commands:

```powershell
Copy-Item .env.phase8.example .env.phase8
# Edit .env.phase8 and replace all REPLACE_* values with long random values.
docker compose --env-file .env.phase8 -f docker-compose.phase8.yml up -d --wait
```

Do not use example or local credentials in production.

## Backend environment

Configure `backend/.env` (ignored by Git) with the local values from `.env.phase8`:

```dotenv
MONGO_URI=mongodb://simtraceEvidenceApp:<MONGO_APP_PASSWORD>@127.0.0.1:27017/simtrace?authSource=simtrace&replicaSet=rs0&directConnection=true
EVIDENCE_S3_ENDPOINT=http://127.0.0.1:9000
EVIDENCE_S3_REGION=us-east-1
EVIDENCE_S3_BUCKET=simtrace-evidence
EVIDENCE_S3_ACCESS_KEY_ID=simtraceEvidenceApp
EVIDENCE_S3_SECRET_ACCESS_KEY=<MINIO_APP_PASSWORD>
EVIDENCE_S3_FORCE_PATH_STYLE=true
EVIDENCE_SCANNER_PROVIDER=clamav
EVIDENCE_CLAMAV_HOST=127.0.0.1
EVIDENCE_CLAMAV_PORT=3310
EVIDENCE_CLAMAV_TIMEOUT_MS=120000
```

The generated MongoDB and MinIO passwords are hexadecimal and safe to embed in the sample connection string. Do not expose these values in logs or source control. Provision `EVIDENCE_MANIFEST_PRIVATE_KEY` through a secret manager or protected deployment secret separately; do not place the private key in the project archive.

The MinIO application identity is scoped to `simtrace-evidence` and receives list/get/put/delete permissions only for that bucket. The MinIO root identity is used only by the one-shot initialization container. MongoDB application identity receives `readWrite` on `simtrace` only; root credentials are initialization-only.

## Verify infrastructure

```powershell
docker compose --env-file .env.phase8 -f docker-compose.phase8.yml ps
docker compose --env-file .env.phase8 -f docker-compose.phase8.yml logs mongo-rs-init mongo-app-user-init minio-init clamav
```

Run a transaction-level database certification from `backend/` after installing backend dependencies:

```powershell
$env:MONGO_URI = 'mongodb://simtraceEvidenceApp:<MONGO_APP_PASSWORD>@127.0.0.1:27017/simtrace?authSource=simtrace&replicaSet=rs0&directConnection=true'
npm run phase8:replica-cert
```

The script verifies `hello`, writable primary, a majority-acknowledged transaction, a deliberate rollback with no partial write, a majority-readable commit and temporary fixture cleanup. It reports topology member count and explicitly marks HA as uncertified for a single node.

## Run migrations and real provider integration

First take a backup of the disposable database. For local testing, `mongodump` must be available in the environment. Never run the migration against production as part of this exercise.

```powershell
# From backend/
$env:MONGO_URI = 'mongodb://simtraceEvidenceApp:<MONGO_APP_PASSWORD>@127.0.0.1:27017/simtrace?authSource=simtrace&replicaSet=rs0&directConnection=true'
npm run migrate:phase6-evidence
npm run phase8:replica-cert
npm run phase7:smoke
```

The existing real-provider integration tests are opt-in. Run them only after the MinIO and ClamAV health checks are operational:

```powershell
$env:PHASE7_TEST_MONGO_URI = $env:MONGO_URI
$env:PHASE7_RUN_PROVIDER_TESTS = 'true'
npm run test:phase7
```

Those tests exercise actual S3-compatible PUT/GET/delete operations and actual ClamAV clean/EICAR results when the configured services are live. They are not substitutes for the authenticated application-level browser lifecycle tests.

## EICAR

The Phase 7 test creates the standard EICAR test string in memory and uploads it only to the disposable private bucket. Expected outcome: ClamAV returns `infected`; the evidence must remain rejected/quarantined and must not be downloadable. Do not use real malware samples.

## Backup and restore

Use authenticated MongoDB Database Tools against the disposable local database. Store backup files outside the repository and protect them as sensitive evidence data. Example:

```powershell
mongodump --uri="$env:MONGO_URI" --archive=simtrace-phase8.archive --gzip
mongorestore --uri="$env:MONGO_URI" --archive=simtrace-phase8.archive --gzip --drop
```

The restore example is destructive to the target database; use a separate empty disposable restore database for certification. Do not run `--drop` against any shared or production database.

MinIO data persists in the `phase8_minio_data` volume. For a complete restore drill, snapshot/copy the volume using a provider-supported backup method and verify object hashes after restore. A MongoDB backup alone does not back up evidence objects.

## Stop and remove local test data

To stop without deleting volumes:

```powershell
docker compose --env-file .env.phase8 -f docker-compose.phase8.yml down
```

To delete all local MongoDB, MinIO and ClamAV volumes, use the guarded script:

```powershell
.\infra\phase8\teardown-local.ps1
```

This is destructive and prompts for an exact confirmation phrase.

## Production onboarding requirements

The local stack does not onboard a production provider. Production deployment still requires:

- A selected managed MongoDB replica set or properly operated multi-member cluster, TLS, least-privilege application/migration identities, monitoring, encrypted backups and a tested restore/failover plan.
- A private production S3 bucket, HTTPS endpoint, least-privilege service identity, public access block, encryption at rest, access logging, versioning/object-lock decisions consistent with retention policy, and a tested object backup/restore process.
- A private ClamAV service or approved managed scanner, restricted network access, verified current signature database, resource limits, health monitoring and alerting.
- Ed25519 signing key stored in a secret manager/HSM-backed key service where available, key identifier, public-key distribution and tested rotation.
- TLS, secret rotation, monitoring, alerting, incident response and deployment-specific browser tests.

Never claim production onboarding from successful local MinIO/ClamAV tests. Never claim HA from a one-node replica set.
