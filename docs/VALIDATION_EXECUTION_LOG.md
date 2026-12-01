# Validation Execution Log — Priority A follow-up

Date: 2026-09-17

## Checks executed

### Repository/configuration

- YAML parsing: `docker-compose.production.yml` — PASS.
- YAML parsing: `render.yaml` — PASS.
- JSON parsing: `vercel.json` — PASS.
- TypeScript/TSX syntax transpilation across canonical backend/web/component/e2e trees — PASS; 227 files parsed, 0 syntax errors.
- `scripts/staging-smoke.mjs` Node syntax check — PASS.
- Backend `npm ci --dry-run` — PASS; the backend lockfile is internally consumable by npm. The dry-run also exposed the current local Node runtime as 22 while the project requires Node 22.

### Dependency-backed checks

These could not be certified in this execution environment:

- Web `npm run type-check`.
- Web `npm test`.
- Web `npm run build`.
- Backend `npm run type-check`.
- Backend `npm test`.
- Backend `npm run build`.
- Playwright browser execution.
- Docker image build/boot.
- Live staging smoke tests against MongoDB and Redis.

Reason: the environment does not have Node 22 and does not have a complete dependency installation. The backend package cache is incomplete (`zod` was not available offline), and registry installation could not be completed. The web project also does not yet contain a root `package-lock.json`.

## Fixes made from validation findings

- Production CORS allow-list is strict.
- Live operations are authenticated and organization-scoped.
- Live device/alert counts are backend-derived rather than hardcoded.
- WebSocket authentication is required outside explicit development demo mode.
- WebSocket realtime events and rooms are organization-scoped.
- Demo login requires explicit `DEMO_MODE=true` and `DEMO_ORGANIZATION_ID` and is rejected in production.
- Production rejects default frontend and Redis configuration.
- Redis now attempts a real connection instead of reporting simulated health.
- Backend start command now runs compiled JavaScript, so production does not require the dev-only `tsx` package.
- Production Docker deployment was aligned with MongoDB rather than the obsolete PostgreSQL definition.
- A dedicated web container was added for the Vite SPA.
- Vercel configuration was converted from Next.js output to Vite `dist` output.
- Legacy E2E tests that targeted removed routes and the old auth stub were archived and replaced with canonical security/route smoke tests.
- A staging API smoke script was added.

## Release decision

**NOT YET CERTIFIED.** The code is structurally prepared for the next staging gate, but the dependency-backed build/test/staging results must be produced in a Node 22 environment with network access and real isolated staging infrastructure before the SimTrace → Sentinel integration boundary begins.
