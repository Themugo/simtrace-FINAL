# SIMTRACE Production Environment Contract

The active backend is Mongoose/MongoDB-backed. Production startup now requires:

| Variable | Requirement |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | Optional; defaults to 4000; integer 1–65535 |
| `DATABASE_URL` or `MONGO_URI` | Required MongoDB URI (`mongodb://` or `mongodb+srv://`); if both are supplied they must match |
| `JWT_SECRET` | Required, minimum 32 characters; no production fallback |
| `FRONTEND_URL` or `ALLOWED_ORIGINS` | At least one browser origin must be configured |
| `REDIS_URL` | Reserved configuration only; the current backend RedisService is process-local and does not connect to Redis |
| `LOG_LEVEL` | One of fatal/error/warn/info/debug/trace |

`ALLOWED_ORIGINS` is a comma-separated exact-origin allowlist. Do not use `*` with credentialed requests. Use HTTPS origins in production.

The Vite frontend may receive only public build-time values: `NEXT_PUBLIC_API_URL`/`VITE_API_URL`, `NEXT_PUBLIC_SOCKET_URL`/`VITE_SOCKET_URL`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`/`VITE_STRIPE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_VAPID_PUBLIC_KEY`/`VITE_VAPID_PUBLIC_KEY`. Never provide MongoDB, JWT, payment secret, telecom provider or other server credentials to the frontend build.
