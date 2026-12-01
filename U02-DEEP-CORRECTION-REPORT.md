# SimTrace U-02 Deep Correction Pass

Foundation used: `SimTrace-U02-NODE22-ALIGNED-2026-09-18.zip`.

## Corrections applied

1. **Vitest boundary corrected**
   - Root Vitest now excludes `backend/legacy/**`, `e2e/**`, `mobile/**`, `dist/**`, and `u02-repair-backups/**`.
   - Legacy Mongo/Mongoose tests are no longer treated as canonical root tests.
   - Playwright browser suites remain a separate E2E gate.

2. **Request ID generation hardened**
   - Canonical backend logger now uses Node's native `crypto.randomUUID()` instead of an undeclared root `uuid` dependency.

3. **Navigation contract corrected**
   - Tests now match the current five-domain navigation: Security, Devices, Recovery, Business, Resources.
   - SIMTRACE brand is tested as the current rendered brand.
   - Pricing is tested through the Resources menu using its current label.
   - Resources receives active styling when a resource child route is active, including `/pricing`.
   - Invalid CSS-in-JS `shrink` properties were replaced with valid `flexShrink` properties.

4. **SaaS usage determinism corrected**
   - `getUsage()` now defaults to the actual current YYYY-MM period rather than a stale hard-coded month.
   - `recordUsage()` accepts an optional explicit period for deterministic historical-period operations/tests while retaining the current-period default.
   - The usage test explicitly exercises the seeded August 2026 period.

5. **Security-sensitive generated values hardened**
   - API gateway keys, SaaS API keys, and webhook secrets now use cryptographic randomness.
   - API key hashes now use SHA-256 of the generated secret rather than timestamp-derived placeholder hashes.
   - Generated API/webhook/invoice identifiers use UUIDs where appropriate to reduce collisions.

## Architecture preserved

- PostgreSQL/Supabase remains canonical.
- Mongo/Mongoose remains under legacy and is not reactivated.
- Existing migrations and architecture are preserved.
- No new master brand was introduced.
- No speculative product domain was added.

## Important certification constraint

The supplied foundation ZIP did not contain a root `package-lock.json`. A lockfile must not be fabricated. Generate/retain the authoritative root lockfile in the Node 22/npm 10.9.x environment where the project dependencies can be resolved from the npm registry.

This artifact is therefore a **source-corrected U-02 foundation**, not a claim of production certification. Staging database, Redis, RLS, browser, M-Pesa sandbox, and full end-to-end certification still require live environment evidence.
