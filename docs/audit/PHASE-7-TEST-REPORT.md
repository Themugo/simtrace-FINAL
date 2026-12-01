# SIMTRACE Phase 7 — Test report

## Passed

| Check | Result | Evidence |
|---|---|---|
| Changed TypeScript/TSX transpilation | PASS | 12 changed source/test files parsed without syntax diagnostics |
| Replica-set checker JavaScript syntax | PASS | `node --check backend/scripts/phase7-replica-set-check.mjs` |
| Compose YAML syntax | PASS | Parsed `docker-compose.phase7.yml`; confirmed MongoDB, MinIO, MinIO init and ClamAV services |
| S3-compatible adapter protocol simulation | PASS | PUT, GET, integrity, MIME, streaming, download URL, health read/write/delete and object deletion |
| Independent presigned SigV4 verification | PASS | Independently recomputed canonical request and signing key; signature matched; 300-second expiry and `content-type;host` signed headers confirmed |
| ClamAV protocol simulation | PASS | PING, VERSION, clean stream, EICAR FOUND and health check |
| Phase 6 baseline archive SHA-256 | PASS | Exact expected SHA-256 verified |
| Phase 6 baseline ZIP integrity | PASS | No corrupt ZIP entries |

## Blocked / not run

| Check | Result | Reason |
|---|---|---|
| Root production build | BLOCKED | `vite: not found` (dependencies absent) |
| Backend unit/integration tests | BLOCKED | `vitest: not found` (dependencies absent) |
| Backend semantic type-check | BLOCKED | `@types/node` missing; dependency installation timed out |
| MongoDB migration | NOT RUN | No MongoDB server or Docker available |
| MongoDB replica-set transaction smoke test | NOT RUN | No MongoDB server or Docker available; mongoose dependency absent |
| Full concurrent custody test | NOT RUN | Requires replica-set test database and dependencies |
| Real S3/MinIO integration | NOT RUN | No provider endpoint or credentials; Docker unavailable |
| Real ClamAV integration | NOT RUN | No ClamAV daemon/signature database; Docker unavailable |
| Browser end-to-end tests | NOT RUN | No dependencies/browser backend/infrastructure available |

## Reproduction commands

```bash
# From repository root — local disposable infrastructure
docker compose -f docker-compose.phase7.yml up -d

# Configure backend/.env from backend/.env.example, then install backend dependencies
cd backend
npm ci
npm run migrate:phase6-evidence
node scripts/phase7-replica-set-check.mjs
npm run phase7:smoke

# Optional integration tests (use a disposable replica set and configured MinIO/ClamAV)
PHASE7_TEST_MONGO_URI="mongodb://127.0.0.1:27017/simtrace_phase7_test?replicaSet=rs0&directConnection=true" \
PHASE7_RUN_PROVIDER_TESTS=true npm run test -- __tests__/phase7-evidence.integration.test.ts
```

The provider protocol simulations in this execution used local deterministic test servers and are not equivalent to tests against a live S3 service or ClamAV daemon.
