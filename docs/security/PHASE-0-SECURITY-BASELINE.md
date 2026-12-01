# SIMTRACE Phase 0 — Security Baseline

## Corrected in this working copy

1. **Production JWT secret:** `backend/src/config/environment.ts` no longer accepts a hardcoded production signing secret. Production requires an explicitly supplied `JWT_SECRET` of at least 32 characters. A local-only development fallback remains for non-production environments.
2. **Database URI:** production requires an explicit MongoDB URI. Conflicting `DATABASE_URL` and `MONGO_URI` values are rejected; non-MongoDB URI schemes are rejected because the active backend uses Mongoose.
3. **CORS:** `backend/src/middleware/security.middleware.ts` now permits only configured `ALLOWED_ORIGINS` plus `FRONTEND_URL`; arbitrary browser origins are no longer reflected. Non-browser requests without an Origin header remain permitted.
4. **Synthetic authentication:** active modular login no longer issues JWTs for fabricated user IDs. It fails closed with 503 until persisted-user authentication is migrated.
5. **Frontend environment exposure:** Vite injects only four explicit public browser values. No general `process.env` object or backend secret is exposed by the Vite config.
6. **Intelligence/AI/live APIs:** global operational and intelligence endpoints now require authenticated `super_admin` access until tenant/resource-scoped authorization exists.
7. **WebSockets:** anonymous and invalid-token guest fallbacks have been removed. Room joins require signed device/case scopes or a matching organization claim; global event broadcasts are restricted to `super_admin`.
8. **Public health endpoint:** environment and process-memory details have been removed; the endpoint now returns 503 when MongoDB is disconnected.

## Outstanding security work

- The socket organization claim is signed but does not by itself prove current membership or session revocation. Phase 1 must validate active account/session membership against persisted records.
- Device and case room subscriptions remain unavailable to ordinary tokens unless the server issues the relevant signed resource scope. This is intentionally fail-closed until resource authorization is implemented.

- Credential rotation status for any historically exposed MongoDB secret is **NOT TESTED**. The ZIP has no Git history and no access to Render/Vercel secrets. Rotate any exposed credential at the provider and verify old credentials no longer authenticate.
- Legacy `backend/middleware/auth.ts` has a development fallback and a production missing-secret guard; confirm all legacy route deployments are disabled or receive the same production secret policy before migrating routes.
- Intelligence, AI and live endpoints are currently `super_admin`-only because there is no tenant/resource scope in the current data queries. This is a temporary containment policy, not the final role model.
- Modular `GET /api/auth/me` trusts token claims and does not currently load a persisted user or validate token version/session revocation.
- Rate-limit and brute-force tracking are process-local in-memory maps; they do not provide coordinated protection across multiple instances.
- Review logs for location, IMEI, phone, evidence and authentication data minimization/redaction.
- Verify all device-location/evidence access is authorized, purpose-limited, consent-aware where required and auditable.
- Conduct dependency vulnerability scanning after lockfile regeneration.

## Security boundary

Location and evidence capabilities must be limited to owner-authorized recovery, consent-based safety sharing or properly authorized institutional access. Covert device access, unauthorized camera/microphone activation and unauthorized tracking are not acceptable product workflows.
