# SIMTRACE SBOM and Dependency Security Report

**Status:** AUTHORITATIVE SBOM AND FULL SCA BLOCKED

## Manifest/lockfile consistency findings

The root `package.json` and `package-lock.json` disagree on numerous direct dependencies, including React/ReactDOM (manifest 19.x versus lock 18.3.1), React Leaflet, Vite-related dependencies, `@google/genai`, and others. The backend lockfile omits declared `pg` and `@types/pg`; the mobile lockfile omits declared Expo document-picker, file-system and sharing packages. Direct dependency mismatch counts were inventoried for each workspace.

Offline installation attempts failed because required package metadata/tarballs were not cached (`@google/genai` in root and `@types/pg` in backend). Therefore a clean `npm ci` cannot be demonstrated from this environment.

## Security workflow added

The reusable GitHub security workflow now runs:

- `npm ci` and full `npm audit --audit-level=high` for root and backend, including development dependencies;
- Gitleaks repository/history secret scanning;
- CodeQL JavaScript/TypeScript security-extended analysis.

The main CI workflow invokes this reusable workflow, and production frontend deployment depends on its success.

## Offline audit result

`npm audit --offline --audit-level=high` returned zero advisories for the cached lock data. This is not an authoritative result because declared manifests and lockfiles are inconsistent and dependencies could not be installed. It must not be presented as a clean full dependency audit.

## Required closure

- Reconcile package manifests and lockfiles for root, backend and mobile under Node 20.x.
- Review React/ReactDOM/React Leaflet peer compatibility.
- Install dependencies with `npm ci` in a clean CI environment.
- Run full SCA, secret scan, CodeQL and container scan.
- Generate an authoritative CycloneDX/SPDX SBOM from the resolved dependency graph.
- Remediate exploitable critical/high advisories and independently verify the result.
