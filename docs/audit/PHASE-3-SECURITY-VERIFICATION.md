# SIMTRACE Phase 3 — Security Verification

| Control | Implementation result | Verification status / limitation |
|---|---|---|
| Persisted user lookup | Reuses existing `User` model/collection | Source inspected; runtime not tested |
| Session-backed JWT | SHA-256 token hash persisted in `UserSession`; session expiry and revocation checked | Source implemented; tests not run |
| Refresh rotation | New session issued; old token hash deleted | Source implemented; tests not run |
| Single logout | Deletes current session row | Source implemented; tests not run |
| Logout-all/password reset | Increments `tokenVersion`; clears session rows | Source implemented; tests not run |
| Account disabled/suspended check | Legacy and modular auth middleware check persisted account state | Source implemented; tests not run |
| Login abuse controls | Auth rate limiter, IP failure tracker and persisted per-account lockout | Source implemented; tests not run |
| Device ownership verification | Separate registration and reviewed verification states | Implemented; private provider is blocked |
| Claim conflict detection | Active claims by different claimants are flagged; approval blocked while competing claim remains | Implemented; tests not run |
| Central authorization | Current owner, verified-owner requirements, security hold, delegated scope/expiry, organization membership | Implemented in service/key routes; full route review pending |
| Evidence privacy | Private object keys hidden from ordinary queries; signed-download abstraction; no public URLs | Provider unconfigured; no runtime proof |
| MIME/size validation | PDF/JPEG/PNG/WebP, maximum 10 MB | Source implemented; upload provider blocked |
| Evidence integrity | Provider hash/size comparison | Adapter unconfigured; not tested |
| Malware scanning | Scanner adapter contract; only clean evidence can be approved | Scanner unconfigured; blocked |
| Dispute hold | Active dispute and `securityHold` block transfer/delegation and relevant review operations | Source implemented; tests not run |
| Dispute adjudication | Reviewer assignment, recorded decision, conditional device state update | Source implemented; multi-collection transaction not guaranteed |
| Transfer consistency | Existing transfer collection reused; open transfers move to disputed/resolved | Conditional updates; runtime/transaction tests pending |
| In-app notifications | Existing Notification model used | Persistence not tested; no external delivery certification |
| Audit trail | Security actions written to existing AuditLog | App writes append-style; DB immutability not verified |
| IMEI/serial at rest | Legacy plaintext fields retained | OPEN — encryption migration required |
| Production HMAC secret | Existing HMAC service retained | BLOCKED — production secret not provisioned |
| Manufacturer/carrier confirmation | Provider categories only | NOT IMPLEMENTED — no provider credentials |

## Security release blockers

- Configure and test a private evidence provider.
- Configure and test malware scanning.
- Provision production `DEVICE_IDENTIFIER_HMAC_KEY`.
- Complete IMEI/serial encryption-at-rest migration.
- Verify MongoDB indexes and transaction/recovery behavior on the actual deployment topology.
- Restrict audit collection write/update/delete privileges at the database layer.
- Execute auth/device integration and browser tests in the supported Node 20 environment.
