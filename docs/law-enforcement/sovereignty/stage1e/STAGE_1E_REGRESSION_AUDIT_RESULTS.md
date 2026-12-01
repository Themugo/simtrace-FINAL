# Regression audit results

The following 36 of 41 audit scripts exited successfully after schema extraction and audit-path updates: Stage 1E schema/repository audit (8 source checks represented by its summary), Stage 0 foundation, Stage 1 sovereignty static, Phase 4 investigation, officer governance (44/44), adoption gate, institutional static, runtime contract (4/4), prototype routes (31/31), enterprise governance honesty (10/10), and P0 device identity/history (15/15).

Five scripts are blocked or fail for known reasons:
- Stage 1D foundation audit: 7/8; investigation still contains cross-database ObjectId references.
- Stage 1C boundary audit: 7/8; shared evidence, custody, institutional, notification/outbox models and legacy service imports are not fully rebound.
- Live staging gate: blocked because `STAGING_API_URL`, `WEB_BASE_URL` and `STAGING_ACCESS_TOKEN` are not configured.
- Production certification preflight: blocked because this environment runs Node 22.16.0 while the project declares Node 20.x.
- Stage 1D sovereignty smoke script also exits non-zero because bare Node cannot load the `.ts` imports (`ERR_UNKNOWN_FILE_EXTENSION`); TSX/Vitest dependencies are not installed. This script is an execution blocker included in the five nonzero audit categories; its own runtime limitation is recorded here.

The backend semantic typecheck exits with TS2688 because `@types/node` is unavailable. Vitest exits 127 because `vitest` is not installed. `npm ci --ignore-scripts --prefer-offline --no-audit --no-fund` timed out after 45 seconds. No MongoDB replica-set, browser, staging or authority infrastructure tests ran.

