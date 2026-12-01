# SIMTRACE Phase 8 — Implementation report

**Status: PHASE 8 LOCAL ONBOARDING TOOLING IMPLEMENTED; LIVE INFRASTRUCTURE AND LIFECYCLE CERTIFICATION BLOCKED BY EXECUTION ENVIRONMENT.**

**Baseline:** `SIMTRACE-PHASE7-FULL-UPDATED-PROJECT-20261128.zip`  
**Baseline SHA-256:** `103cce4b87fffd8828ac48550c3917101169efd54dbfa173857c7edff8cc027`

## Summary

Phase 8 adds a separate authenticated local integration stack and repeatable setup/certification tooling. It does not replace Phase 7 adapters. The existing provider adapters remain responsible for S3-compatible private object storage and ClamAV streaming scans.

The execution container did not provide Docker/Compose, MongoDB, MinIO, ClamAV, Node 20 or installed npm dependencies. No production provider credentials or signing-key secret were supplied. Consequently, live infrastructure could not be provisioned and no real migrations, transaction tests, storage/scanner tests, browser tests or failover tests are claimed as passing.

## Implemented in source

- Added `docker-compose.phase8.yml` with authenticated MongoDB 7 `rs0`, generated MongoDB internal-auth keyfile, MinIO, ClamAV, and one-shot initialization services.
- MongoDB root credentials are supplied through `.env.phase8`; application credentials are separately created with `readWrite` on the `simtrace` database only.
- MinIO root credentials are separate from the application identity. Initialization creates a private `simtrace-evidence` bucket, disables anonymous access, creates a bucket-scoped list/get/put/delete policy, attaches it to the app identity and applies browser CORS.
- ClamAV is exposed only on loopback for local development; it is not published on a public interface.
- Added `.env.phase8.example`; the local PowerShell setup script generates four independent random development passwords and never overwrites an existing `.env.phase8`.
- Added guarded teardown script requiring an exact confirmation phrase before deleting persistent volumes.
- Added `backend/scripts/phase8-replica-set-certification.mjs`: verifies `hello`, `rs0` writable primary, majority transaction commit/read, intentional transaction rollback with no partial write and cleanup. It explicitly reports whether three or more members were observed and does not equate a single node with HA.
- Added backend npm script `phase8:replica-cert`.
- Added operational onboarding, migration, real-provider test, EICAR, backup/restore and production requirements documentation.
- Added infrastructure readiness and certification reports.

## Infrastructure choices

| Component | Local Phase 8 choice | Actual execution status |
|---|---|---|
| Database | MongoDB 7 authenticated single-node `rs0` | Compose definition added; not provisioned |
| Object storage | MinIO private bucket, bucket-scoped app policy | Compose definition added; not provisioned |
| Malware scanner | ClamAV 1.4 | Compose definition added; not provisioned |
| Manifest signing | Existing Ed25519 implementation | No key supplied/provisioned; no live signing certification |

The local replica set is intentionally single-node. It is sufficient to test MongoDB transaction capability but cannot certify high availability, elections or failover. Production should use a managed or properly operated multi-member replica set.

## Actual verification performed

- Phase 7 archive SHA-256: passed.
- Phase 7 archive ZIP integrity: passed.
- Phase 8 Compose YAML parse using PyYAML: passed.
- MongoDB initialization shell scripts: `sh -n` passed.
- Replica-set certification script: `node --check` passed.
- npm root `ci --ignore-scripts --offline`: blocked with `ENOTCACHED` for `@google/genai`; npm cache does not contain required packages.
- npm backend `ci --ignore-scripts --offline`: blocked with `ENOTCACHED` for `zod`; npm cache does not contain required packages. Node v22.16.0 also reports unsupported engine because the backend declares Node 20.x.

## Not executed / blocked

- Docker Compose validation by Docker CLI and container startup.
- MongoDB replica-set initialization and authenticated app-user creation.
- Phase 6 evidence migration and index verification.
- MongoDB majority transaction certification against a live server.
- MinIO bucket policy, private access, signed PUT/GET, delete and restore tests.
- Real ClamAV daemon version/signature freshness, clean and EICAR scan tests.
- Complete evidence lifecycle against live MongoDB + MinIO + ClamAV.
- Retention/legal-hold concurrency and provider deletion race tests.
- Browser tests and full project builds.
- Production account onboarding, production key provisioning, backup/restore and multi-node failover.

## Required next operator actions

1. On a machine with Docker Desktop/Compose v2, open the project and run `infra/phase8/setup-local.ps1`.
2. Configure `backend/.env` using the generated `.env.phase8` credentials; do not commit either file.
3. Install root and backend dependencies using the repository lockfiles with the repository-supported Node 20.x runtime.
4. Run `backend/scripts/phase8-replica-set-certification.mjs` and require a PASS result.
5. Run the Phase 6 migration against a disposable database and verify collections/indexes.
6. Run the existing Phase 7 provider integration tests with `PHASE7_RUN_PROVIDER_TESTS=true` only after MinIO and ClamAV are healthy.
7. Complete authenticated application-level and browser lifecycle tests.
8. Provision production services and Ed25519 key through the target deployment's secret manager; rerun tests against staging before production.

## Baseline preservation and delivery

The extracted Phase 7 baseline contained 1,032 files. All 1,032 baseline files remain present; 17 Phase 8 files were added and three existing files were modified. No baseline file was removed. Runtime dependency directories and local secrets are excluded from delivery.

## Verdict

**NOT PRODUCTION-READY / NOT LIVE-INFRASTRUCTURE-CERTIFIED.** Phase 8 provides a stronger and more repeatable local onboarding path, but the requested real service provisioning and certification could not be performed in this environment. No production credentials or secrets were fabricated.
