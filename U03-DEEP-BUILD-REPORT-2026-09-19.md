# SimTrace U-03 Deep Build Report — 2026-09-19

Foundation: `SimTrace-U02-DEEP-HARDENED-NEXT-2026-09-19`

## Implemented

1. Domain contract
   - Added explicit truth-state, confidence and temporal-validity fields to intelligence entities, relationships, events and risk assessments.
   - Added canonical provenance and intelligence-reference persistence.
   - Expanded correlation entity/relationship types to cover account, Device DNA, incident, alert and evidence domains.

2. Persistence
   - Added `supabase/migrations/20260919010000_u03_central_intelligence_core.sql`.
   - Added PostgreSQL repository methods for provenance and references.
   - Added indexes and tenant RLS for new tables.

3. Authorization
   - Added `VIEW_INTELLIGENCE` and `MANAGE_INTELLIGENCE` permissions.
   - Added purpose/sensitivity/authorization/consent policy.
   - Added intelligence authorization middleware to the intelligence API boundary.

4. API
   - Added canonical entity retrieval, provenance and reference endpoints.
   - Added provenance, event and reference creation endpoints.
   - Existing graph/search/risk endpoints now use the intelligence permission boundary.

5. UI
   - Replaced the fabricated intelligence graph with API-backed data.
   - Replaced the fabricated entity dossier with canonical API data.
   - UI displays truth state, confidence, temporal validity and provenance presence.
   - No simulated entity dataset remains in the two U-03 intelligence pages.

6. Tests and gate
   - Added `__tests__/u03Intelligence.test.ts` for authorization and truth-state contracts.
   - Added `scripts/u03-certification-gate.mjs`.
   - Added `npm run u03:gate`.
   - Canonical Vitest script now explicitly excludes legacy/E2E/archive/backup test trees.

## Validation performed in build environment

`node scripts/u03-certification-gate.mjs` — PASS, all U-03 static contract checks passed.

The full npm dependency installation could not be completed in this isolated build environment because npm registry access timed out. Therefore this artifact is **not represented as fully locally test-certified** until the Windows foundation environment runs `npm install`/`npm ci`, type-check, build and tests.

## Certification status

U-02.7 remains certified from the user's Windows environment.

U-03 is **implemented but not yet certified**. Required next live/local evidence:

- `npm ci` or verified dependency install
- `npm run type-check`
- `npm run build`
- `npm run test:canonical`
- `npm run u03:gate`
- backend tests
- staging Supabase migration
- staging RLS/tenant isolation checks
- authenticated API authorization matrix
- browser journey validation

No claim of live intelligence-source integration is made by this artifact.
