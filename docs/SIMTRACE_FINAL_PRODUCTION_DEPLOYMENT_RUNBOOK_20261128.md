# SIMTRACE Final Production Deployment Runbook

## Release posture

This checkpoint is **ENGINEERING COMPLETE — RUNTIME CERTIFICATION PENDING**. Do not deploy as a public production service until the gap register and approval register are closed. Keep `COMMERCIAL_LIVE_PAYMENTS_ENABLED=false` in all environments until a separately authorized release.

## Authentication secrets and OTP providers

- Set `SECRET_HASH_KEY` to a dedicated random value of at least 32 bytes in the secret manager. Do not use the example placeholder or a source-code default.
- Configure `AT_API_KEY` + `AT_USERNAME` or the approved Twilio account credentials for SMS/voice; configure `SENDGRID_API_KEY` for email OTP.
- Verify provider sandbox submission, recipient status, expiry, wrong-code attempt limits, resend throttling and failure cleanup. Never expose OTP values in logs or client responses.
- Provider acceptance is not handset delivery. Ensure ingress proxy/WAF/CDN logs redact M-Pesa callback query secrets.

## Runtime and dependencies

1. Use Node.js 20.x as declared by root/backend `engines` and project version files.
2. Install root, backend and mobile dependencies from their lockfiles in CI; do not regenerate lockfiles casually.
3. Run root/backend/mobile typechecks and test suites.
4. Build web production bundle and run Playwright in Chromium, Firefox and WebKit.
5. Build Android and iOS through approved EAS/Xcode pipelines with production-specific API URLs and signing profiles.

## Database order

1. Provision MongoDB replica set and PostgreSQL separately.
2. Confirm `DATABASE_URL`/`MONGO_URI` targets MongoDB and `POSTGRES_URL` targets PostgreSQL. Never cross-wire the two.
3. Inspect remote migration history, especially the corrected INFRA-09 version `20260917045000`. Reconcile any previously recorded `20260917040000` version using a reviewed migration-history plan.
4. Back up both databases.
5. Apply PostgreSQL migrations in unique timestamp order and MongoDB migration scripts in documented order.
6. Verify RLS with actual database roles and adversarial tenant identities.
7. Run migration, rollback, restore and concurrency suites before deploying the API.

## Payment provider activation

- Keep live payments off.
- Configure sandbox secrets only in a secret manager.
- Execute provider sandbox cases and preserve signed raw event evidence.
- Verify callbacks, retries, duplicate/replay behavior, refunds, reversals and settlement statements.
- Obtain provider, finance, accounting, tax, legal, privacy and security approval.
- A separately authorized release manager must approve activation. Engineering must not change the flag independently.

## Mobile and notification deployment

- Verify generated Android/iOS manifests match the minimized permissions in source.
- Use HTTPS API URLs and WSS socket URLs.
- Confirm Expo project ID, push credentials, Android application ID, iOS bundle ID, entitlements and signing profiles.
- Test on real devices. Provider push acceptance must not be labeled as handset delivery.
- Confirm location sessions require server-side consent, scopes and expiry.

## Post-deployment smoke tests

- Health endpoint and database health.
- Login/session refresh and logout.
- Device registration and ownership verification.
- Family and institutional authorization checks.
- Location consent create/start/stop/revoke.
- Evidence upload, quarantine, scan and private download.
- Notification enqueue, provider ticket/receipt and acknowledgement.
- Commercial invoice/payment state remains pending until verified provider evidence.
- Audit log integrity and tenant boundaries.

## Rollback

Stop background workers first, disable provider initiation, preserve webhook inbox and audit evidence, roll back application code only after compatibility review, and restore databases only from verified backups with a documented recovery point. Never delete or rewrite financial events to make a rollback appear clean.
