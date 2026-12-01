# SIMTRACE Migration and Environment Inventory — 28 November 2026

## Migration inventory

The project contains 11 SQL migrations under `supabase/migrations/`. All migration names use a 14-digit version prefix and all versions are unique. Exact filenames, byte sizes and checks are recorded in `docs/evidence/final-readiness-migration-inventory-20261128.json`.

## Runtime environment observed

- Node.js: `v22.16.0`.
- Root and backend package manifests declare Node `20.x`.
- npm: `10.9.2`.
- `npm ci --ignore-scripts --no-audit --no-fund` was attempted but timed out; no `node_modules` directory was installed.
- Docker, PostgreSQL client/server tools, MongoDB tools, Redis server, Android SDK/ADB/emulator, Xcode, Expo CLI, Vite, Vitest, Jest and ESLint were unavailable.
- Required Daraja, Stripe, database and Expo environment variables were absent from this execution environment. Only presence/absence was checked; no values were printed.
- No non-example `.env` file was found.
- `env.production.template` keeps `COMMERCIAL_LIVE_PAYMENTS_ENABLED=false`.

Machine-readable inventory: `docs/evidence/final-readiness-environment-inventory-20261128.json`.

## Limitation

This is a local execution-environment inventory, not a statement about the user's own computer or production infrastructure. No database service was contacted and no migration was applied.
