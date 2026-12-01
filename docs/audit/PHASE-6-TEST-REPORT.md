# Phase 6 Test and Verification Report

**Status: SOURCE CHECKS ONLY — NOT CERTIFIED.**

## Test source added

- `backend/__tests__/evidence-manifest.test.ts`: Ed25519 manifest signature round-trip, modified-manifest rejection and missing-key fail-closed behavior.
- `__tests__/evidenceReporting.test.ts`: SHA-256 behavior and explicit failure when private evidence storage is unconfigured; no seeded evidence is expected.

## Checks to execute in a fully provisioned environment

1. Root, backend and mobile dependency installation using the declared Node version.
2. TypeScript checks and production builds for all workspaces.
3. All Phase 1–5 regression suites.
4. Phase 6 Vitest suites.
5. MongoDB replica-set integration tests for transaction support, event sequencing, concurrent append races, duplicate requests and transaction rollback.
6. Migration idempotency and legacy-record verification.
7. Real private storage upload, stored-object re-read and server-side SHA-256 comparison.
8. Real malware scanner clean/infected/timeout/unavailable callbacks and signature/replay verification.
9. Reviewer and owner authorization tests for history, export and legal holds.
10. Ed25519 key provisioning, public-key verification outside the application, rotation and recovery tests.
11. Retention dry-run, legal-hold exclusion, active-dispute exclusion and real object deletion tests.
12. Browser tests for evidence workspace, access denial, custody verification and mobile layouts.

## Runtime environment

The extracted project has no root or backend `node_modules`. Host Node is `v22.16.0`; project root and backend declare Node `20.x`. Full application tests and builds were not run. MongoDB, object storage, malware scanning, signing-key provisioning and browser integration were not available for runtime verification.

No tests are marked passed unless actually executed in this workspace. A passing source syntax check is not a semantic type check or integration test.

## Executed in this workspace

- TypeScript/TSX syntax transpilation for **17/17 changed TypeScript files**: passed. This is syntax-only validation.
- Pure custody hash runtime checks using the transpiled source: deterministic canonical serialization and mutation detection passed.
- SHA-256 runtime check: calculated digest and verified matching bytes passed.
- Storage fail-closed runtime check: upload rejected with `EVIDENCE_STORAGE_UNAVAILABLE` as expected.
- Ed25519 runtime checks using the transpiled manifest signer: signature round-trip passed, altered manifest rejected, missing signing key rejected.
- Standalone independent manifest verification script: generated fixture verified successfully.
- ZIP integrity and SHA-256 checks: passed for the delivered archive.

## Blocked

- Root `npm run build`: blocked (`vite: not found`).
- Backend `npm test -- --run`: blocked (`vitest: not found`).
- Backend TypeScript check: blocked because `@types/node` is not installed.
- MongoDB, object storage, malware scanner, browser and native device integrations were not available; no live integration tests were run.
