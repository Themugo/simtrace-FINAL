# U-02.2 Dependencies / Build Status

**Status:** In progress; reproducibility blocker remains.

## Confirmed

- Root `package.json` declares Node 22.x and npm 10.8.2.
- Backend has a committed `backend/package-lock.json`.
- Backend TypeScript is configured to exclude `legacy`, scripts and tests from the production compilation boundary.
- `Dockerfile.web` expects a root `package-lock.json` and uses `npm ci`.
- Render web configuration also uses `npm ci`.

## Blocker

The transferred foundation does not contain a root `package-lock.json`. A clean root lockfile could not be generated in this isolated environment because the npm registry/cache required by the dependency graph was unavailable. No fabricated lockfile was added.

## Required before U-02 certification

Generate the root lockfile in a network-enabled Node 22/npm 10.8.2 environment, commit it, then execute a clean install followed by:

- `npm run type-check`
- `npm run build`
- `npm test`
- E2E/static/runtime-contract validation

The absence of the root lockfile remains a release/reproducibility blocker and is not represented as fixed by this phase.
