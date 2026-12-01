# ADR-001 — SIMTRACE Authoritative Application Architecture

- Status: **Accepted for the Phase 0 working copy; release gates remain open**
- Date: 2026-11-27
- Scope: Web frontend, backend runtime, API routing, database ownership and build/deployment configuration.

## Context

The archive contains a Vite/React browser application, Next.js configuration artifacts, a manual SPA route table, a modular backend and a large legacy backend route/model generation. Root npm dependency metadata was inconsistent with the active source manifest.

## Decisions

### Frontend

Use **Vite + React SPA** as the single authoritative web runtime. Evidence: root package scripts, `index.html`, `src/main.tsx`, `src/App.tsx`, and `vite.config.ts`. Keep `app/**/page.tsx` as page components consumed by the SPA. Keep local `next/*` compatibility adapters while imported modules still require them. Do not run a second Next server. Vercel config is aligned to Vite `dist` and SPA fallback.

### Backend

Use **one modular Express runtime under `backend/src/`**. `backend/server.ts` remains a compatibility process entry that delegates to `backend/src/server.ts`. `backend/src/app.ts` and `backend/src/routes/index.ts` own middleware and mounted API routes. Legacy route modules remain unmounted and inventoried until each is migrated, consolidated or formally retired.

### API ownership

`backend/src/routes/index.ts` is the sole active route mount registry. No legacy route is activated by filename or test-only mounts. Every future migration must document path, method, auth scope, controller/service, models, frontend consumer and tests.

### Database ownership

The active runtime connects to MongoDB through Mongoose. Modular controllers/services currently use `backend/src/models/`. Legacy route code continues to depend on `backend/db/index.ts` and `backend/models/`. The intended target is domain-owned modular models, but schema consolidation is deferred until collection and schema equivalence is proven. No destructive migrations are allowed in Phase 0.

### Configuration and security

The backend environment validator owns runtime config. Production must supply MongoDB, a 32+ character JWT secret and explicit browser origins. CORS is allowlist-only. The Vite build exposes only explicitly public browser variables.

### Build/test/deployment

The web app builds with Vite and emits `dist/`; backend builds/tests from its own package. Frontend/backend reusable workflows are invoked by one central CI workflow. Node 20.x is the declared runtime. Primary hosted deployment: Vercel for the Vite SPA and Render for the modular backend (`render.yaml` at repository root). Railway configuration is retained as an alternate provider file, not the authoritative deployment path. Self-hosted Compose is a separate optional deployment profile with Vite SPA and Express/MongoDB containers behind Nginx. Root npm lockfile regeneration is still blocked by unavailable registry access; Docker is unavailable here; therefore reproducible web installation, container builds and deployment are not yet certified.

## Consequences

- The existing manual SPA router remains a known maintenance risk and has a registry document.
- Next.js artifacts are retained but inactive pending dependency/reference verification.
- The backend exposes only 16 active route declarations today; the 992 legacy declarations are not production-reachable through the active router.
- Login is fail-closed until persisted-user auth is migrated, preventing synthetic identities from receiving valid JWTs.
- The system is not production-ready until P0/P1 defects and test gates are closed.

## Rejected alternatives

- Automatically selecting Next.js because `vercel.json` and old documentation say Next.js: rejected because the actual root build/entry scripts are Vite and the root manifest does not declare Next.js.
- Mounting all 77 legacy route modules: rejected because it would bypass deliberate auth, model, route contract and data ownership migration.
- Replacing the database/model layer wholesale: rejected because it risks existing data and schema compatibility.
