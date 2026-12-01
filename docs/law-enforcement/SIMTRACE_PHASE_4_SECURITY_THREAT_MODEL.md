# Phase 4 Security Threat Model

Controls include persisted-session authentication, Phase 3 officer actor resolution, command scope checks, case scope checks, HMAC-only lookup, masked responses, purpose capture, no owner/location disclosure, rate limiting expected at the deployment/API gateway, idempotency keys, optimistic versioning, transaction-backed case/event writes and fail-closed release middleware.

Residual risks: no live database or penetration test was available; no distributed rate limiter was added in this checkpoint; governance event append and case transaction are separate commits; business/repair/evidence content is deliberately excluded from police views.
