# Device Enrollment — Deployment, Migration and Configuration

## 1. Order of operations
1. Fix the inherited install blockers (see handover §6): regenerate `backend/package-lock.json` (missing `pg`, `pdfkit`), resolve the root lockfile `npm ci` crash, run on Node 20.x as pinned.
2. Deploy backend. Enrollment is inert until clients call it; integrations stay `awaiting_credentials` until configured.
3. Run the migration (below) against each environment.
4. Configure CORS: `ALLOWED_ORIGINS` must contain the web origin; the backend now allows the `X-Simtrace-*` headers.
5. Deploy web (Vite build now succeeds; the inherited `redirect` shim defect is fixed).
6. Build mobile with EAS (the native module cannot run in Expo Go).
7. Configure provider credentials one by one and certify each on real devices before marking it certified.

## 2. Migration
```bash
cd backend
MONGO_URI=... npm run migrate:device-enrollment -- --dry-run   # shows indexes to create, never drops
MONGO_URI=... npm run migrate:device-enrollment                # creates collections + indexes (idempotent)
```
Rollback (no data loss):
```bash
MONGO_URI=... npm run migrate:device-enrollment -- --rollback               # drop only new secondary indexes
MONGO_URI=... npm run migrate:device-enrollment -- --rollback --drop-empty  # also drop new collections that are empty
```
Code rollback: revert to the baseline commit; new collections are ignored by the old code. The `auditlogs` union schema is backward compatible with both historic writers. **Not executed in this environment (no MongoDB available).**

## 3. Configuration
| Variable | Required for | Notes |
|---|---|---|
| `PLAY_INTEGRITY_PACKAGE_NAME`, `PLAY_INTEGRITY_SERVICE_ACCOUNT_JSON`, `PLAY_INTEGRITY_ALLOWED_CERT_SHA256` | Android L2 | Service account needs Play Integrity API; enable API in Play Console and link the Cloud project. Secrets in a secret manager only. |
| `PLAY_INTEGRITY_REQUIRE_LICENSED` | optional | Enforce Play licensing verdict |
| `APPLE_TEAM_ID`, `APPLE_BUNDLE_ID`, `APPLE_APP_ATTEST_ROOT_CA_PEM` | iOS L2 | Root CA PEM must be obtained from Apple and verified by the operator; not bundled. |
| `APP_ATTEST_ALLOW_DEVELOPMENT` | dev only | Ignored when `NODE_ENV=production` |
| `APPLE_SIGNIN_AUDIENCES` | Sign in with Apple | Bundle/Services IDs |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `OAUTH_SUCCESS_REDIRECT` | Google sign-in | `JWT_SECRET` must also be set (no fallback) |
| `ATTESTATION_VALIDITY_SECONDS` | optional | Default 7 days |
| `ENTERPRISE_MANAGEMENT_WEBHOOK_SECRETS` | L4 | `providerId:secret` pairs, secret ≥ 32 chars |
| Mobile `EXPO_PUBLIC_PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER` | Android L2 | Public project number |

Mobile build: `mobile/app.json` declares the App Attest (`production`) and Sign in with Apple entitlements; enable both capabilities on the App ID. The local module `mobile/modules/simtrace-installation-identity` is autolinked by Expo; Android depends on `com.google.android.play:integrity:1.4.0`.

## 4. Operating notes
- Revocation works from any authenticated session (lost device) — direct users to *Device Security → Revoke*.
- Critical risk events revoke installation credentials automatically only for high-confidence signals (duplicate installation key, App Attest counter regression). Users re-enroll after review.
- Security-event resolution: owners can only acknowledge; organisation admins resolve org-scoped events; platform admins resolve all. Every decision is audited.
- Telecom, insurer, police and MDM integrations are **not** live; see the external-dependency register in the handover report.
