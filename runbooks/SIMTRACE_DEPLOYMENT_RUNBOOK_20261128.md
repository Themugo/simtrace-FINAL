# SIMTRACE Deployment Runbook — Certification Candidate

## Current restriction

This build is **NOT READY for production**. Use only a controlled development or staging environment. Keep `COMMERCIAL_LIVE_PAYMENTS_ENABLED=false`. Do not point test builds at production customer data.

## Reproducible setup

1. Use the Node major version declared by `.nvmrc`/`.node-version` (Node 20.x).
2. Install root dependencies with the committed lockfile.
3. Install backend dependencies with the backend lockfile/declared package manager.
4. Install mobile dependencies using the mobile package manifest and lockfile.
5. Provision disposable PostgreSQL, MongoDB replica set and Redis services.
6. Configure environment variables from `.env.example` and `env.production.template`; use sandbox-only credentials. Never commit secrets.
7. Apply PostgreSQL migrations in order and run the MongoDB migration scripts in a disposable database.
8. Run the root, backend and mobile static checks, tests and builds.
9. Run Playwright after installing Chromium, Firefox and WebKit.
10. Run provider sandbox tests only after the merchant sandbox account and public HTTPS callbacks are configured.

## Production-like environment configuration

- Use HTTPS for web/API and WSS for sockets.
- Use managed secret storage, not checked-in `.env` files.
- Configure separate PostgreSQL and MongoDB connection strings.
- Configure Redis/BullMQ connection and worker health checks.
- Configure storage bucket private by default and scanner integration fail-closed.
- Configure provider webhook URLs, signing secrets, encryption key and key rotation process.
- Configure email/SMS delivery provider and test its actual acceptance/delivery states.
- Configure Expo/APNs/FCM credentials separately from backend provider credentials.
- Configure observability, audit logs, redaction, retention and alert routing.

## Deployment sequence

1. Deploy database migrations to staging and verify schema.
2. Deploy backend/API and workers.
3. Verify health, queue lag, provider status, audit persistence and authorization.
4. Deploy web app.
5. Build and distribute mobile internal testing binaries.
6. Run end-to-end smoke tests with dedicated test accounts.
7. Review gap register and release approvals.
8. Do not deploy production payment activation without a separate authorized release record.

## Rollback

- Stop background workers before rolling back code if worker/schema compatibility is uncertain.
- Use a forward-fix migration where destructive rollback would risk financial/audit history.
- Restore database only from a verified backup and only under an approved recovery procedure.
- Preserve provider webhook inbox and settlement evidence for reconciliation.
- Never delete successful payment/refund/credit-note/audit history to restore a prior UI state.

## Security certification checkpoint additions

### MongoDB least-privilege application identity

The production Compose topology now creates a dedicated `simtrace_app`-style MongoDB account with only `readWrite` on the `simtrace` database. The MongoDB root account is reserved for first-time database bootstrap and must never be used by the backend application.

Set `MONGO_ROOT_USER`, `MONGO_ROOT_PASS`, `MONGO_APP_USER` and `MONGO_APP_PASSWORD` in the deployment secret store. The app username must be 3–64 URI-safe alphanumeric/underscore/hyphen characters; the app password must be 32–128 URI-safe alphanumeric/underscore/hyphen characters. The init script runs only when the MongoDB data volume is first initialized. For an existing volume, create the database-scoped user manually with an authenticated administrator session, verify its `readWrite` role is limited to `simtrace`, and then update the application connection URI. Do not delete a production volume to force the init script to run.

### PostgreSQL commercial ledger

Production backend startup now requires `POSTGRES_URL` with `sslmode=require`, `sslmode=verify-ca` or `sslmode=verify-full`. The production Compose file passes this value explicitly. Provision a dedicated application database role with only the permissions needed by SIMTRACE migrations and runtime queries; do not use a PostgreSQL superuser for application traffic.

### Reverse proxy and rate limiting

The production Compose topology has one Nginx hop. `TRUST_PROXY_HOPS=1` is therefore the default in production and must match the actual proxy chain. Never set Express `trust proxy` to `true` or an unrestricted value. If the backend is deployed behind a different proxy chain, determine and set the exact trusted hop count before enabling IP-based rate limiting.

### Mobile production builds

Production EAS builds must set `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SOCKET_URL` to HTTPS endpoints. The app config now rejects missing, localhost, loopback and non-HTTPS production endpoints. Localhost defaults remain development-only.

### Load testing

The k6 profiles require `SIMTRACE_LOAD_TEST_TARGET=staging`, `ALLOW_NON_PRODUCTION_LOAD_TEST=true`, an explicit `API_BASE_URL`, and a dedicated synthetic `API_AUTH_TOKEN`. Concurrency is capped at 250 VUs in these profiles. Run only against isolated staging with approval, synthetic records and an agreed test window. No load test was run as part of this checkpoint.
