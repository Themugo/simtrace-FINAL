# SimTrace Real Validation Runbook

This runbook is the release gate between Priority A cleanup and Sentinel integration.

## Required environment

- Node.js 22.x
- npm 10.x
- MongoDB staging instance
- Redis staging instance
- Docker Engine/Desktop for image validation
- Playwright-capable browser runtime
- Network access to configured staging dependencies

## Gate 0 — environment

```bash
npm run validate:environment
```

The command must report all checks as PASS. In particular, the root `package-lock.json` must exist.

## Gate 1 — web

```bash
npm ci
npm run type-check
npm test -- --run
npm run build
```

## Gate 2 — backend

```bash
cd backend
npm ci
npm run type-check
npm test -- --run
npm run build
cd ..
```

## Gate 3 — container

Build the web and backend production images and verify they start with production configuration only.

## Gate 4 — staging infrastructure

Verify MongoDB and Redis are reachable using real credentials and that health endpoints report actual dependency state rather than simulated success.

## Gate 5 — security

Verify:

- authentication is mandatory
- organization context comes from the authenticated session
- sensitive intelligence queries are organization-scoped
- websocket rooms are organization-scoped
- demo mode is disabled
- production secrets are not defaults

## Gate 6 — workflows

Exercise the canonical intelligence workflow from authenticated operator through organization-scoped create/read/update and realtime notification.

## Gate 7 — browser E2E

Run Playwright against the deployed staging URL. Validate login, dashboard loading, navigation, API failures, realtime connection, and logout.

## Gate 8 — dependency/security scan

Run the organization's approved dependency scanner and container scanner. No critical findings may remain without documented risk acceptance.

## Gate 9 — release acceptance

Create a signed release checklist recording exact commit, image digests, staging URL, test results, dependency versions, and outstanding accepted risks.

**Do not begin Sentinel integration until Gates 0–9 are green.**
