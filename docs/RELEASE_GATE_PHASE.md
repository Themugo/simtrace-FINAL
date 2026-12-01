# SimTrace Release Gate Phase

This phase is validation-only. It does not begin Sentinel integration.

## Required environment

- Node.js 22.x
- npm 10.x compatible with the committed lockfiles
- Network access to the npm registry for a clean dependency install
- MongoDB staging instance
- Redis staging instance
- isolated staging hostname(s)

## Local dependency/build gate

From the repository root:

```bash
node scripts/release-gate.mjs
```

The script fails closed if Node 22 or either required lockfile is unavailable. It then runs web and backend dependency installation, type checks, tests, and production builds.

## Staging gate after local build is green

Set staging-only environment variables from `env.staging.template`, then deploy the web and backend artifacts. Never use production credentials in staging.

Run:

```bash
STAGING_API_URL=https://<staging-api> node scripts/staging-smoke.mjs
```

The staging smoke gate must confirm:

1. Public health endpoint is available.
2. Protected intelligence endpoints reject anonymous requests.
3. Protected live operations reject anonymous requests.
4. Protected AI endpoints reject anonymous requests.

Then execute the full authenticated organization-isolation and WebSocket tests using dedicated staging organizations.

## Acceptance rule

No Sentinel integration work starts until:

- dependency installs are reproducible,
- web/backend builds are green,
- automated tests are green,
- staging health is green,
- authentication is green,
- organization isolation is verified,
- intelligence workflow is verified,
- WebSocket isolation is verified,
- Playwright passes,
- dependency/security scans are reviewed,
- release acceptance is signed off.
