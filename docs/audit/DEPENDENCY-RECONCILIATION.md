# SIMTRACE Dependency Reconciliation

## Root frontend

The original root `package.json` described a Vite 6 / React 19 app, while the original `package-lock.json` root described Next.js 15 / React 18 and did not include several dependencies declared by the manifest. The lock also resolves different major versions for core packages. The `bun.lock` root dependency declaration was closer to the original manifest, but the project did not declare Bun as its package manager and CI/deployment instructions use npm.

The root manifest has been normalized to `simtrace-frontend@1.0.0`, Node 20.x, Vite scripts, type-check/test/E2E scripts, and explicit React typings/Playwright development dependencies. **The npm lockfile remains unresolved**: a safe lock regeneration was attempted but package registry access timed out in this environment. Do not run `npm ci`, certify a Vercel build, or claim reproducible frontend installation until `package-lock.json` is regenerated using the corrected manifest in an environment with npm registry access and then committed.

## Backend

`backend/package.json` and `backend/package-lock.json` agree on package identity and declared dependency root. The backend production TypeScript config now compiles only `server.ts` and `src/**/*.ts`, matching the active modular runtime; legacy route/model generations remain preserved but outside the production build until migrated. `npm ci --dry-run --ignore-scripts --offline` completed successfully against the backend lockfile. This is a lock consistency/install-plan check only; dependencies were not installed and the backend was not built or tested.

## Mobile and E2E

The mobile app has its own package manifest and lockfile. It is a separate Expo/React Native application with its own dependency generation; do not merge its React 18 dependency tree into the React 19 web app. The E2E package has a separate manifest, while the root Playwright config and CI need one consistent dependency installation path. Root Playwright is now declared for the root E2E command, but root lock regeneration remains pending.

## Verification limitation

The container has Node v22.16.0 while `.nvmrc` and package engine declarations specify Node 20.x. There were no installed root/backend dependencies. Registry access timed out during root lock generation. Consequently, no application build, type-check or test result is represented as passed.
