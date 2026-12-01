# SIMTRACE Institutional & Telecom Integrations — Test Report

## Static checks executed

- TypeScript/TSX syntax transpilation via the globally installed TypeScript compiler API: **PASS** for all 12 changed/new TS/TSX files checked (models, routes, worker, migration, integration test, pages, SPA router and API client).
- Existing repository import-integrity audit: **PASS** — 317 scanned frontend/backend source files, zero missing relative imports.
- Existing static application route-contract audit: **PASS** — 34 required contracts, zero failures.
- New institutional static audit (`npm run validate:institutional`): **PASS** — 24/24 checks covering router mount, auth, role gates, state machine, scopes, subject binding, execution rechecks, maker-checker, staff acceptance, request draft/supplement/cancel, emergency post-event review, privacy and incident workflows, expiry worker, provider fail-closed behavior, private evidence and frontend route wiring.
- Backend `npm run type-check`: **BLOCKED** before source checking because `@types/node` is unavailable in the incomplete dependency tree (TS2688).
- `npm ci --ignore-scripts --no-audit --no-fund --prefer-offline`: **BLOCKED** by execution timeout; dependency tree is incomplete.
- Backend Vitest integration suite: **NOT RUN** because `vitest` is unavailable (command exit 127).
- Frontend production build: **NOT RUN** because `vite` is unavailable (command exit 127).
- MongoDB migration: **NOT RUN**; no MongoDB service/URI is available in this environment.
- Browser/E2E suite: **NOT RUN**; Playwright/browser runtime and a running application/database are unavailable.
- Telecom sandbox/webhook tests: **NOT RUN**; no provider-approved credentials or webhook secrets were supplied.

## Added automated integration coverage

`backend/__tests__/institutional-integrations.integration.test.ts` covers:
1. Institution registration and staff owner creation.
2. Verification evidence submission and independent review.
3. Agreement review, signature evidence, execution and activation.
4. Agreement-backed scope grant.
5. Direct subject authorization.
6. Scoped access request, maker-checker approval and minimal account-existence disclosure.
7. Self-approval rejection.
8. Authorization revocation blocking execution.
9. Agreement, scope, authorization and request expiry enforcement.
10. Request draft, submit, more-information supplement and emergency post-event review.
11. Data-subject privacy case review and resolution evidence.
12. Security incident containment and regulatory-notification evidence tracking, including controller 72-hour / processor 48-hour target calculation when role is recorded.

These tests are authored but are not reported as passed until executed in an environment with the project dependencies and MongoDB test runtime. The incident workflow test asserts the 72-hour controller target; processor target is calculated as 48 hours by the same route branch.

## Required local verification

Use the repository's declared Node 20.x runtime:

```bash
cd backend
npm ci
npm run migrate:institutional
npm run type-check
npm test -- --run __tests__/institutional-integrations.integration.test.ts
npm run build
```

Then run the full backend and frontend test suites, start MongoDB, execute the migration against a disposable database, and run browser journeys at 320/360/390/430px plus tablet/desktop.

## Release assessment

**Implementation:** source delivered.  
**Build verified:** no.  
**Test verified:** no.  
**Provider integration verified:** no.  
**Legal verification:** no; qualified review required.  
**Production approved:** no.
