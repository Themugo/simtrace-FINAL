# SIMTRACE Phase 2 Security Verification

| Control | Result | Evidence / limitation |
|---|---|---|
| Signed token required | PARTIALLY VERIFIED | Device router applies existing JWT middleware; no runtime test executed. |
| Persisted account required | PARTIALLY VERIFIED | New middleware queries `users` collection and checks tokenVersion/status. |
| Persisted role used | PARTIALLY VERIFIED | Middleware overwrites role from database before role checks. |
| Owner-scoped listing/detail | PARTIALLY VERIFIED | Query and resource checks implemented; integration tests added but not run. |
| Cross-account device denial | NOT TESTED | Integration test added; no dependencies installed. |
| IMEI masking | PARTIALLY VERIFIED | Serializer masks identifier; unit/integration tests added but not run. |
| Duplicate registration | PARTIALLY VERIFIED | HMAC + unique raw identifier index + duplicate-key handling implemented; migration for legacy rows required. |
| Manual verification | PARTIALLY VERIFIED | Pending/manual-review state implemented; evidence storage/provider absent. |
| Ownership transfer | PARTIALLY VERIFIED | Owner initiation, recipient acceptance and legacy sender confirmation implemented; the device owner/status update is conditional, while the transfer record is updated separately; runtime test not run. |
| Delegated authorization | PARTIALLY VERIFIED | Persisted manager scopes/expiry/revocation implemented; runtime test not run. |
| Audit logging | PARTIALLY VERIFIED | AuditLog writes required; no DB-level immutability controls verified. |
| At-rest identifier encryption | VERIFIED FAIL | Raw IMEI/serial remain in existing collection for legacy compatibility. |
| Full Phase 1 session validation | VERIFIED FAIL | Active login remains fail-closed; persisted refresh sessions are not checked. |
| Production HMAC key | BLOCKED BY EXTERNAL DEPENDENCY | Set and verify `DEVICE_IDENTIFIER_HMAC_KEY` in each deployment secret manager. |
