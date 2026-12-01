# Quarantined legacy integration suites (pre-hardening contract)

These four suites were written against an earlier backend and cannot pass against
the current code base, independent of environment:

- They import `{ app }` from `backend/server.ts`, which no longer exports `app`
  (it exports `createApp` and, on import, bootstraps the production server,
  which calls `process.exit(1)` when its dependencies are unavailable).
- They assert behaviour that was deliberately removed during security hardening,
  for example a session token issued directly by `POST /api/auth/register`
  (registration now returns `verificationRequired: true` and issues no session
  until the email/phone is verified), and unscoped police/telecom endpoints.

They are excluded from `npm test` by `backend/vitest.config.ts` rather than deleted
so the scenarios they describe can be ported to the current contract. Current
coverage for these areas lives in `__tests__/auth.test.ts`,
`__tests__/modular-auth.test.ts`, `__tests__/modular-authorization.test.ts`,
`__tests__/device-ownership.routes.test.ts`, `__tests__/recovery.routes.test.ts`
and `__tests__/personal-account-capacity-and-imei.integration.test.ts`.
