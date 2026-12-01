# SIMTRACE Phase 0 — Test Baseline

## Test assets found

- Root Vitest configuration: `vitest.config.ts` (jsdom).
- Root setup: `vitest.setup.ts`.
- Backend Vitest configuration: `backend/vitest.config.ts` (node, backend unit/integration tests).
- Backend production TypeScript scope: `backend/server.ts` plus `backend/src/**/*.ts`; legacy modules are not part of the active runtime build.
- Backend test files: `backend/__tests__/**/*.test.ts` and `backend/tests/**/*.test.ts` per config.
- Playwright configuration: `playwright.config.ts`; E2E specs under `e2e/`.
- Mobile Jest configuration: `mobile/jest.config.js`.
- Multiple workflow files invoke overlapping frontend/backend checks.

## Phase 0 test changes

Added backend tests for production environment validation, CORS allowlisting, fail-closed modular login and role authorization for global intelligence/AI/live endpoints. Updated Playwright configuration to own its Vite dev server, and aligned CI labels/commands with the Vite frontend.

## Execution status

| Check | Status | Evidence / limitation |
|---|---|---|
| Root `npm ci` / lock validation | **VERIFIED FAIL / BLOCKED** | Original root lock does not match the root manifest; offline dry-run then failed because registry metadata for a declared package was not cached.
| Backend `npm ci` dry-run | **PARTIALLY VERIFIED** | Offline dry-run produced a 1,025-package install plan without lock mismatch; no actual install.
| Frontend TypeScript check | **NOT TESTED** | No dependencies installed; Node version differs from `.nvmrc`.
| Frontend Vite build | **NOT TESTED** | No dependencies installed.
| Root Vitest suite | **NOT TESTED** | No dependencies installed.
| Backend TypeScript check | **NOT TESTED** | No dependencies installed.
| Backend Vitest suite | **NOT TESTED** | No dependencies installed.
| Playwright browser suite | **NOT TESTED** | No dependencies or browser binaries installed.
| Docker image build | **NOT TESTED** | Docker executable unavailable in this environment.
| Vercel/Render deployment | **NOT TESTED** | No provider access or deployment credentials.

No test suite is marked as passing based on source inspection alone.
