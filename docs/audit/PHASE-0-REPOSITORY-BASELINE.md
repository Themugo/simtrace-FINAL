# SIMTRACE Phase 0 — Repository Baseline

## Source baseline

- Supplied archive: `simtrace-FINAL-main.zip`
- Archive entries: 1,929
- Archive includes Git metadata: **No**
- Baseline archive SHA-256 is recorded in `BASELINE_ARCHIVE_SHA256.txt`.
- Working copy extracted under `simtrace-FINAL-main/`; original archive remains unchanged.
- Baseline date: 2026-11-27.

## Runtime and package facts at archive intake

| Item | Observed value |
|---|---|
| `.nvmrc` | `20` |
| Root package name/version | `react-example@0.0.0` |
| Root scripts | Vite `dev`, `build`, `preview`; `lint` ran `tsc --noEmit` |
| Root manifest | Vite 6 / React 19 family |
| Root npm lock root | `simtrace-frontend@1.0.0`, Next.js 15 / React 18 family |
| Root Bun lock | Vite / React 19 dependency declarations; no declared package manager in root manifest |
| Backend package | `simtrace-backend@1.0.0`, Node 20.x |
| Backend npm lock | Root package metadata matches backend manifest |
| Mobile package | Expo Router / React Native 0.73 / React 18 |
| E2E package | Playwright package declaration in `e2e/package.json`; root script/dependency wiring incomplete |
| Local inspection runtime | Node v22.16.0, npm 10.9.2 |
| Dependencies installed in working copy | No root or backend `node_modules` at intake |

## Architecture evidence

- Frontend entry: `index.html` -> `src/main.tsx` -> `src/App.tsx`.
- Frontend build: root `package.json` uses Vite.
- Frontend page modules: `app/**/page.tsx`; the active SPA imports a subset using lazy imports.
- Backend entry: `backend/package.json` start script -> `backend/server.ts` -> `backend/src/server.ts`.
- Active API router: `backend/src/routes/index.ts`; five modules and 16 route declarations.
- Legacy backend route directory: 77 modules and 992 route declarations; not mounted by the active router.
- Active DB driver: Mongoose via `backend/src/config/database.ts`.
- Legacy DB schema file: `backend/db/index.ts`; 102 distinct `mongoose.model()` declarations.
- Model source families: 20 files under `backend/models/` and 14 files under `backend/src/models/`.
- No Dockerfile was present in the archive although Compose/CI/Railway configuration referenced one; frontend/backend Dockerfiles and a static SPA Nginx config have been added in the working copy.
- The original production Compose file used PostgreSQL and a root Dockerfile, inconsistent with the active Mongoose backend and Vite frontend; it has been aligned to MongoDB + separate SPA/backend containers.

## Verified findings vs unverified items

### Verified by static source inspection

1. Root frontend scripts invoke Vite, not Next.js.
2. `index.html` loads `/src/main.tsx`.
3. `src/App.tsx` is the active SPA shell and manual route table.
4. Vercel config initially declared Next.js and `.next` output, inconsistent with the root build. It has been aligned to Vite in this working copy.
5. Root npm lock and package manifest have incompatible dependency roots.
6. Active backend server delegates to `backend/src/server.ts`.
7. Active modular API router mounts health, auth, live, intelligence and AI route modules only.
8. Legacy `backend/routes/` modules are not mounted by the active router.
9. The modular login controller previously minted JWTs for synthetic identities; it now fails closed pending persisted authentication migration.
10. Modular environment configuration previously contained a hardcoded JWT default; production now requires an explicit 32+ character secret.
11. Modular CORS previously accepted arbitrary origins; it now uses the explicit allowlist.

### Not verified in this environment

- Production credentials have been rotated. The archive has no `.git` history and no connected production secret manager.
- Any live deployment is running this exact archive.
- Vercel/Render deployments or DNS are healthy.
- Existing production database contents, indexes or collection counts.
- Browser route behavior, real authentication, payment providers, telecom integrations or mobile runtime.
- Full frontend/backend builds and test suites; dependencies were not installed.

## Git and checkpoint note

The supplied archive does not contain `.git`. No Git commit or historical branch checkpoint can be created without the original repository clone. The original ZIP is preserved unchanged, and the completed working copy will be delivered as a separate ZIP.
