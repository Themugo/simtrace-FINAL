# Phase 5 Security and Privacy Report

## Controls in source

- Authenticated API and persisted-account validation.
- Verified ownership checks on consent, session and ingestion.
- Device security-hold and active-dispute denial.
- Named recipient, purpose, granular scopes and expiry.
- Revocation invalidates sessions.
- Idempotency keys for session and location ingestion.
- Coordinate encryption at rest with AES-256-GCM and required external key.
- Coordinates excluded from default model selection and admin audit responses.
- Location retrieval is authorization-scoped and audited.
- History query bounds and result limits.
- No claim of IMEI-based location or unavailable external providers.
- Mobile foreground/background permission prompts are explicit and separate.
- Retention job defaults to dry-run and excludes active recovery and legal-hold records.

## Residual risks

- Production key management and rotation not configured.
- Audit immutability is not database-enforced.
- Legacy `/api/track` endpoint remains in the repository and requires separate retirement/hardening.
- Native OS permission behavior and background operation are not device-tested.
- Recipient invitation acceptance and family/guardian legal workflows remain incomplete.
- Database transactions and multi-document atomicity are not verified.
- Rate-limit policy is inherited from the global API limiter; dedicated per-device limits require load testing.
- Admin exceptional access to precise location is intentionally not implemented.
