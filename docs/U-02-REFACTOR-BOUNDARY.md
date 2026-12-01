# U-02.3 Duplicate / Legacy Boundary

**Status:** Completed for the identified source-duplication boundary; validation continues.

## Changes

- Removed 52 paired JavaScript source artifacts from `backend/src` where the canonical TypeScript source exists.
- Preserved the canonical TypeScript implementations and existing `.js` import specifiers required by Node ESM resolution after compilation.
- Consolidated 11 duplicated `RepositoryBase` implementations onto `backend/src/repositories/domains/_base.ts`.
- Moved the Mongo/Mongoose `backend/scripts/seed-users.ts` tooling into `backend/legacy/tooling/seed-users-mongo-legacy.ts` rather than deleting historical functionality.

## Preservation rule

No files under `backend/legacy/` were deleted. Historical migration material remains available for reference.

## Validation requirement

The backend TypeScript build must be run in a Node 22 environment before these source-boundary changes are considered certified. The current transfer environment lacks an installed dependency tree for a full build.
