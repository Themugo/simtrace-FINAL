# SIMTRACE Phase 4 — Security Verification

## Implemented controls

- Persisted account authentication and `requirePersistedAccount` middleware.
- Current device owner and `ownershipVerificationStatus=verified` required to report.
- Server-side ownership is resolved from Device records; no owner ID is accepted from the request.
- Active disputes, security holds and pending transfers block report activation.
- Device state update uses a conditional update and permits only `active` or `recovered` source states.
- Active report uniqueness is enforced with a partial unique index.
- Third-party possession escalates to the existing dispute and security-hold workflow.
- Owner recovery confirmation requires password reauthentication and current verified ownership.
- Reviewer queue is role-restricted; law-enforcement reviewer queue is assignment-scoped.
- Reviewer assignment checks persisted target reviewer role.
- Precise last-known location is excluded by default and omitted from admin queue and notification payloads.
- Private evidence must already be available and malware-scan clean.
- Audit records are created for key transitions.
- Delegated access is revoked on report activation and not silently restored.

## Explicitly unavailable

- Remote OS lock/wipe/location.
- Carrier or manufacturer device-control operations.
- Private evidence provider and malware scanner.
- MFA step-up for recovery confirmation.
- Database-enforced immutable audit storage.

## Residual risks

- Multi-document transitions are not guaranteed atomic without MongoDB replica-set transactions or an outbox/saga.
- Location fields are not field-encrypted by this phase.
- Audit append-only behavior is not database-enforced.
- The reviewer role model uses existing persisted roles (`admin`, `super_admin`, `law_enforcement`); finer-grained reviewer scopes should be added before broad institutional rollout.
- Repeated owner password entry is not a substitute for MFA or risk-based step-up.

**Security decision: PARTIALLY IMPLEMENTED — do not enable production recovery operations until runtime tests, database transaction review and provider configuration are complete.**
