# SIMTRACE Remediation and Retest Report

## Internal remediation completed

| Finding | Change | Internal verification | Independent/runtime status |
|---|---|---|---|
| SEC-001 | Persisted-account authentication decision; current role/status/token version loaded on every modular bearer request | 9/9 pure decision behavior checks; static audit; integration regression tests authored | Vitest/Mongo integration blocked; independent retest pending |
| SEC-002 | Personal account middleware rejects `x-api-key`; partner credentials remain separately scoped | Static audit and regression test authored | Integration test blocked |
| SEC-003 | `TRUST_PROXY_HOPS` is bounded and applied before rate limiting; production default 1 | Static audit and environment tests authored | Proxy-chain runtime test pending |
| SEC-004 | Helmet default CSP enabled for API responses | Static audit and response-header integration test authored | Integration/browser test blocked; frontend CSP remains open |
| SEC-005 | Legacy Redis throttling/abuse controls reject requests on service failure; legacy CSRF fails closed without session-bound verifier | Static audit | Module not mounted; runtime tests not run |
| INF-001 | MongoDB app user creation script grants only `readWrite` on `simtrace`; healthcheck authenticates as app user | Bash syntax, Compose YAML and static audit | MongoDB clean-volume test blocked |
| INF-002 | Production requires TLS PostgreSQL URL; backend startup calls `connectPostgres` | Static audit and environment tests authored | PostgreSQL runtime test blocked |
| MOB-001 | Production Expo config rejects localhost/non-HTTPS/missing endpoints | 3/3 direct config behavior checks | Native EAS build and binary inspection pending |
| PERF-001 | k6 scripts require staging approval, synthetic token, HTTPS remote target and max 250 VUs; stale endpoint removed | JS syntax and static audit | k6 unavailable; no load run |

## Regression coverage added

- Role demotion after login.
- Suspended account after login.
- Token-version revocation.
- Legacy plaintext user API key rejection.
- Sessionless JWT rejection.
- Persisted authentication decision facts.
- CSP response header.
- Production PostgreSQL TLS requirement.
- Bounded trusted proxy count.

## Retest limitation

The integration tests were authored but not executed because dependencies could not be installed. The 9/9 authentication helper checks and 3/3 mobile config checks were executed directly; they do not substitute for API/database/browser/device integration tests.
