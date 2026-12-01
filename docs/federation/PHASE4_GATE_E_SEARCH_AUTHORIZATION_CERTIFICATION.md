# Gate E — Authoritative Search Authorization

**Status: `implemented_unverified`**

## Implemented

- Added a resolver that reads persisted InstitutionalAuthorization consent records and verified InstitutionalLegalAuthority records.
- Consent is bound to the target subject, purpose, scope, active status, granted time and expiry.
- Legal-process authorization is bound to subject, jurisdiction, verified status, scope and validity.
- Legal-process searches additionally require an active LostDeviceReport assigned to the requesting user.
- Search planning requires a resolved authorization decision and verifies subject, purpose, jurisdiction, reference and expiry.
- Planning remains distinct from dispatch; no participant is contacted by this service.

## Limitations

- The existing data model is not a general external legal authorization registry. Authority evidence remains subject to existing institutional review processes.
- Case assignment uses the existing SIMTRACE LostDeviceReport assignedReviewerId field, not a certified external police case-management integration.
- Consent and legal review semantics need legal/privacy review for each jurisdiction and use case.
- No database-backed positive/negative authorization tests were run.

## Release condition

Integrate the authoritative consent and case-management systems required for each jurisdiction, independently verify legal basis and assigned case, define policy versioning and scope, and test all fail-closed scenarios including service outage and revocation immediately before dispatch.
