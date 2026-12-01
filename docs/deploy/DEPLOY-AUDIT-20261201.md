# SIMTRACE deploy audit and fixes — 2026-12-01

Scope: every deploy and CI path in the repository. That covers Vercel (web SPA), Render, Railway and Docker (backend), Expo/EAS (mobile), and GitHub Actions (`ci.yml`, `backend.yml`, `frontend.yml` and `security.yml`).

## Root causes found and fixed

| # | Failure | Where it broke | Fix |
|---|---------|----------------|-----|
| 1 | Vercel no longer builds Node 20 projects (from 2026-10-01). `engines.node: "20.x"` failed every new deploy. | Vercel, Actions | Node 24 everywhere: `engines`, `.nvmrc`, `.node-version`, Dockerfiles (`node:24-alpine`), workflows and Render `NODE_VERSION`. |
| 2 | `npm ci` failed: lockfiles were out of sync, and npm 10's arborist crashed on the root lockfile. | All installs | Lockfiles regenerated. The backend lockfile was verified with both npm 10 and npm 11. |
| 3 | Backend `tsc` had errors, so `npm run build` failed. | Render, Railway, Docker, `backend.yml` | All type errors fixed (0 errors). Several were real runtime bugs; see below. |
| 4 | Render runs with `NODE_ENV=production`, so `npm ci` skipped devDependencies and `tsc` was missing. | Render | Build command is now `npm ci --include=dev && npm run build && npm prune --omit=dev`. |
| 5 | Production boot needs `POSTGRES_URL`, but `render.yaml` did not declare it. | Render runtime | `POSTGRES_URL` declared (`sync: false`). `DEVICE_IDENTIFIER_HMAC_KEY` is now generated. |
| 6 | High-severity advisory in backend `zod` (<4.6.6) failed `npm audit --audit-level=high`. | `backend.yml`, `security.yml` | Upgraded to zod 4.6.7. Zod 4 removed `ZodError.errors`, so 359 legacy handlers now use `.issues`; the response body is unchanged. |
| 7 | Frontend `tsc` errors failed the Dockerfile.web type-check step and `frontend.yml`. | Docker web, Actions | Fixed with no visual change to the approved six-workspace UI. |
| 8 | Root vitest collected backend and mobile tests under jsdom, and the Nav test asserted a retired header. | `frontend.yml` | Root vitest now covers frontend tests only. The Nav test now asserts the approved navigation. |
| 9 | Backend `npm test` always failed. Causes: 4 suites imported service modules that do not exist; 4 suites imported a removed `app` export and asserted pre-hardening behaviour (register issued tokens); phase suites called super-admin routes without a session or expected retired endpoints. | `backend.yml` (blocks `deploy-frontend`) | Orphaned suites removed. Pre-hardening suites quarantined (`backend/tests/legacy-pre-hardening/README.md`). Phase suites rewritten against the hardened contracts using a persisted-session fixture; auth is not bypassed. Vitest uses CI's MongoDB service URI. |
| 10 | Playwright ran `e2e/archive-legacy` plus four byte-identical copies that log in to the live production site with hard-coded credentials. | `ci.yml` e2e | Archive ignored and duplicates removed. Live-backend acceptance checks run only when `API_BASE_URL` (and test credentials) are set. |
| 11 | The Actions Vercel deploy failed when Vercel secrets were absent (normal with Vercel's Git integration). | `ci.yml` | The deploy step is skipped, with a notice, when the secrets are missing. |
| 12 | Expo was missing modules, Babel config, path-alias support and EAS environments. | EAS builds | Added. `expo export --platform android` bundles successfully. |

Real defects fixed while clearing type errors:
- duplicate `createHash` import in repairer routes;
- missing procurement model imports and an out-of-scope `outcome` in business inspections;
- family relationship capacity check restored;
- temporal-dead-zone ReferenceError in recurring billing;
- stale Expo push tokens are now pruned on `DeviceNotRegistered`.

## Evidence (this sandbox)

- Frontend: `tsc` 0 errors. `vite build` passes on Node 24. Root vitest: 66 passed, 4 skipped.
- Backend: `tsc` 0 errors. Build passes on Node 24. `npm audit` (prod and full) passes the high gate. A Render build simulation (prod env, dev install, build, prune) passes. `node dist/server.js` with production-only dependencies starts and reaches the database-connect step.
- Backend suite: 326 tests pass and 0 tests fail. 22 MongoDB-backed suites cannot start here because the MongoDB binary download is blocked by this sandbox's network policy. They run in GitHub Actions, where `mongodb-memory-server` and the `mongo:7` service are available.
- E2E (Chromium via system Chrome): 36 passed, 4 skipped (live-backend acceptance).
- Mobile: `expo export --platform android` succeeds with HTTPS endpoints set.
- `validate:production-preflight` passes on Node 24; the script now reads `engines` instead of hard-coding 20.x.

## Pre-existing items not changed (not deploy gates)

- `validate:phase4-investigations` and `validate:federated-operations-phase3` already failed at the baseline commit. They report product-scope findings.
- `test:sovereignty` and `audit:stage1d` reference files that do not exist. `test:stage1d-canonical` points at a file outside vitest's include. `audit:stage1e2` reports 14 legacy mongoose session usages. All of these failed at baseline.
- Mobile: `tsc` has 163 errors and 4 jest suites fail. Neither is part of any deploy path; EAS bundling succeeds.

## Required environment (set in each provider; never commit)

- **Render / Railway backend**:
  - `MONGO_URI`;
  - `POSTGRES_URL` with `sslmode=require` (or `verify-ca` / `verify-full`);
  - `JWT_SECRET` (at least 32 characters);
  - `FRONTEND_URL` and `ALLOWED_ORIGINS`.
- **Vercel**: `VITE_API_URL` and `VITE_SOCKET_URL`. The Node version comes from `engines` (24.x). If the project settings pin Node 20, switch them to 24.x.
- **EAS production profile**: `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SOCKET_URL`. Both must be `https://`, non-local URLs; `wss://` is rejected by `app.config.js`, and socket.io upgrades from https.
- **Optional, for Actions deploys**: `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`.
