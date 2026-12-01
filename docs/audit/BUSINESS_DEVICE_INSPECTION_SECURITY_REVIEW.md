# Business Device Inspection — Security Review

## Controls implemented in source
- Authentication and persisted-account middleware on the entire business router.
- Organization selected from a request header/query/body but authorized against the authenticated user's active `InstitutionalMember`; request-supplied organization ID alone never grants access.
- Active, currently verified organization required for create/verify/complete/report generation.
- Explicit per-operation business permission strings for non-owner/non-admin staff.
- Organization ID included in every inspection, case, report and usage query.
- HMAC identifier and masked identifier; plaintext identifier is not persisted in business inspection.
- Device lookup exposes only status/ownership/security flags to classification logic.
- No owner profile, contact, family or location data in business response/report snapshots.
- Verification result distinguishes incomplete from no-adverse-record.
- Idempotency ledger and unique indexes.
- Atomic claim of draft inspection before verification to reduce concurrent duplicate execution.
- Audit events for create, verify, complete, report generation and case updates.
- Notification outbox used for flagged outcomes.

## Residual risks / not certified
- MongoDB unique indexes must be applied with the supplied migration before deployment.
- Runtime race tests and cross-tenant integration tests have not run.
- Daily cap is operational only and does not replace commercial subscription entitlements.
- Branch-level scope is not implemented.
- Report storage is private MongoDB snapshot data; downloadable server-side PDF storage is not implemented.
- Outbox enqueue is not proof of actual notification delivery.
- The implementation must be reviewed against Kenyan data protection requirements and the business's lawful purpose before production use.
