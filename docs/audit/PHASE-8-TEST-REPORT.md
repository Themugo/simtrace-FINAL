# SIMTRACE Phase 8 — Test report

| Test / verification | Command or method | Result | Evidence / reason |
|---|---|---|---|
| Phase 7 archive checksum | `sha256sum -c ...zip.sha256` | PASS | Exact expected SHA-256 verified |
| Phase 7 archive integrity | `unzip -tq ...zip` | PASS | No ZIP errors |
| Phase 8 Compose YAML syntax | Python PyYAML `safe_load` | PASS | Seven service definitions parsed |
| MongoDB replica init shell syntax | `sh -n infra/phase8/mongo-init-replica-set.sh` | PASS | Syntax valid |
| MongoDB app-user init shell syntax | `sh -n infra/phase8/mongo-init-app-user.sh` | PASS | Syntax valid |
| Replica certification JS syntax | `node --check backend/scripts/phase8-replica-set-certification.mjs` | PASS | Syntax valid |
| Root dependency install | `npm ci --ignore-scripts --offline --no-audit --no-fund` | BLOCKED | `ENOTCACHED` for `@google/genai` |
| Backend dependency install (offline) | `cd backend; npm ci --ignore-scripts --offline --no-audit --no-fund` | BLOCKED | `ENOTCACHED` for `zod`; Node v22.16.0 does not match declared Node 20.x |
| Backend dependency install (network attempt) | `cd backend; npm ci --ignore-scripts --no-audit --no-fund` | TIMED OUT | 90-second execution limit reached; partial `node_modules` removed from delivery |
| Docker Compose validation/startup | `docker compose ... up` | NOT RUN | Docker CLI/engine absent |
| MongoDB migration/transaction tests | migration + `phase8:replica-cert` | NOT RUN | No `mongod`/`mongosh`; dependencies absent |
| MinIO real integration | `npm run phase7:smoke` and provider tests | NOT RUN | No MinIO process or credentials |
| ClamAV real integration | provider tests + EICAR | NOT RUN | No `clamd`/`freshclam` process |
| Browser lifecycle tests | Playwright | NOT RUN | No dependency installation or running infrastructure |
| Production failover/restore | staging/production exercise | NOT RUN | No production access or multi-node cluster |

No row marked PASS above is a claim of live provider operation. Syntax validation is not runtime certification.
