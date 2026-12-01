# Production environment inventory

Use the checked-in `env.production.template` as the starting inventory. It is a template only; values are not provisioned or verified by this execution. Populate secrets only in the deployment platform's secret manager.

| Variable/group | Consumer | Classification | Requirement / note |
|---|---|---|---|
| `MONGO_ROOT_USER`, `MONGO_ROOT_PASS` | Mongo bootstrap | Secret | Bootstrap-only; rotate and restrict |
| `MONGO_APP_USER`, `MONGO_APP_PASSWORD`, `MONGO_URI` | Backend/Mongo | Secret | App-scoped DB identity; least privilege |
| `POSTGRES_URL` | Backend ledger | Secret | TLS required (`sslmode=require`) |
| `REDIS_URL` | Backend/workers | Secret | Authenticated private endpoint |
| `JWT_SECRET`, `SECRET_HASH_KEY`, `DEVICE_IDENTIFIER_HMAC_KEY`, `LOCATION_ENCRYPTION_KEY` | Backend | Secret | Dedicated high-entropy keys; provision/rotate separately |
| `COMMERCIAL_WEBHOOK_ENCRYPTION_KEY` | Backend | Secret | Base64 32-byte key; protect/rotate with data migration plan |
| `ANTHROPIC_API_KEY` | Backend AI | Secret | External AI processing currently disabled by source-level policy; keep unset unless reviewed |
| `MPESA_*`, `STRIPE_*` | Payment adapters | Secret/config | Sandbox only; live payments disabled |
| `SENDGRID_API_KEY`, `AT_API_KEY`, `BREVO_API_KEY` | Notifications | Secret | Provision only approved providers |
| `SENTRY_DSN` | Runtime monitoring | Sensitive config | Verify PII scrubbing and real event delivery |
| `NODE_ENV`, `PORT`, `ALLOWED_ORIGINS`, `FRONTEND_URL`, `BACKEND_URL`, `TRUST_PROXY_HOPS` | Backend | Non-secret config | Explicit per environment; no localhost fallback |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL` | Frontend/mobile | Public config | Public values only; no secrets |
| `EVIDENCE_S3_*` | Evidence storage | Secret/config | Private bucket, TLS, encryption, scoped access |

A variable's presence in a template does not prove it is provisioned, valid, or consumed correctly. Confirm exact runtime configuration against the deployed service and secret manager.
