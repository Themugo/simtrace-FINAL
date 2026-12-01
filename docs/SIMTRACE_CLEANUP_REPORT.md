# SimTrace Priority A Cleanup Report

## Completed

1. **Duplicate backend generations separated.** The previous `backend/models`, `backend/routes`, `backend/services`, `backend/modules`, and other non-canonical backend trees were moved to `backend/legacy/` and excluded from the TypeScript production build. Historical code is retained for migration reference.
2. **Canonical backend established.** Production entry is `backend/server.ts -> backend/src/server.ts -> backend/src/app.ts -> backend/src/routes/index.ts`.
3. **Canonical frontend established.** The actual web entry is `index.html -> src/main.tsx -> src/App.tsx` using Vite + React. Next-only configuration and instrumentation were removed.
4. **Node version reconciled.** Web, backend, CI, and mobile CI are standardized on Node 22. Mobile build documentation was corrected from Node 18/22 references to Node 22.
5. **Organization boundary established.** A canonical organization model and server-derived organization context were added. Intelligence records now carry required organization ownership.
6. **Sensitive intelligence queries scoped.** Intelligence search, graph traversal, risk evaluation, alerts, recommendations, anomalies, events, assessments, reviews, and model logs are scoped by authenticated organization.
7. **Client organization spoofing blocked.** Intelligence create operations ignore client-supplied organization IDs and use the authenticated token context.
8. **Demo authentication separated.** The current stub login is explicitly blocked in production. Demo seeding is retained only under `backend/legacy/demo/` and is not included in the production TypeScript build.
9. **Sample tower coordinates removed from the canonical code.** A provider interface and fail-closed cell-tower service were added. No bundled tower list is treated as authoritative intelligence.
10. **Stale readiness/deployment documents archived.** Historical audit/readiness/deployment documents are under `docs/archive/` and are explicitly marked historical.
11. **Vite environment variables corrected.** Browser configuration uses `VITE_*` rather than `NEXT_PUBLIC_*` variables.
12. **CI corrected.** The previous workflows that assumed the wrong working directories/framework were replaced by one canonical CI workflow for web, backend, and mobile boundaries.

## Validation performed in this environment

- Static repository inspection completed after cleanup.
- Canonical import graph inspected and the incorrect `intelligenceEvent.model` import path was corrected.
- The backend dependency installation could not complete within the execution environment, so a full `npm run type-check` / production build could not be truthfully certified here. The test matrix therefore remains a release gate to run in CI/staging with dependencies installed.

## Known remaining work before Sentinel integration

- Replace the development stub authentication with persistent user/org membership.
- Add organization migration tooling for any existing intelligence records that lack `organizationId`.
- Register an approved real cell-tower data provider before enabling tower intelligence.
- Replace any remaining simulated frontend telemetry/controls with real backend-backed states or clearly mark them as demo-only.
- Complete browser E2E and cross-organization isolation tests against MongoDB.
- Establish the final SimTrace-to-Sentinel event/evidence contract after this standalone cleanup is accepted.

## Validation hardening pass

After the initial cleanup review, the following release-blocking issues found during validation were corrected:

- CORS no longer falls back to allow-all; production accepts only the configured frontend origin.
- Live operations endpoints now require authentication and organization context and derive device/alert counts from organization-scoped data rather than hardcoded values.
- WebSocket connections require authentication outside explicitly enabled development demo mode, and organization/device/case rooms are organization-scoped.
- Demo login now requires `DEMO_MODE=true` and an explicit `DEMO_ORGANIZATION_ID`; production cannot use the stub login.
- Redis no longer reports a successful connection without connecting. Production startup requires a real Redis connection; development/test can use the fallback.
- The live controller no longer imports TypeScript source extensions.
- Unused canonical imports were removed.

## Validation limitation

The execution environment used for this pass did not have a complete dependency installation. The backend contained incomplete `node_modules` directories and the root web project has no checked-in `package-lock.json`; registry access was not available long enough to complete installation. Therefore a green production build/test result cannot be claimed from this environment. CI/staging remains the authoritative dependency-backed release gate.
