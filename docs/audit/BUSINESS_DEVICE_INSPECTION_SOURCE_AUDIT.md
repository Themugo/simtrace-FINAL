# Business Device Inspection — Source Audit

Date: 2026-11-29  
Foundation: `SIMTRACE-BUSINESS-WORKSTATION-CHECKPOINT-20261129.zip`

## Reused foundations
- `backend/src/routes/index.ts`: active modular Express route registry.
- `backend/src/routes/institutional.routes.ts`: authenticated institutional organizations and `InstitutionalMember` memberships.
- `backend/src/models/institutional.model.ts`: canonical `InstitutionalPartner` and `InstitutionalMember` models.
- `backend/src/models/device.model.ts`: canonical device records, statuses, ownership verification, security holds and dispute references.
- `backend/src/services/deviceIdentifier.service.ts`: normalization, IMEI validation, HMAC hashing and masking.
- `backend/src/models/auditLog.model.ts`: existing audit store.
- `backend/src/services/notification.service.ts`: durable notification outbox enqueue.
- `app/business/page.tsx`: existing Business Workstation, now connected to inspection, report and case APIs.

## Existing personal verification boundary
`backend/src/routes/imei.routes.ts` performs personal-user quota accounting through `DeviceVerificationUsage` and `DeviceVerificationPolicy`. That endpoint is deliberately not reused for business verification because its quota is per individual user and it has a separate policy.

## Implemented business source
- `backend/src/models/businessInspection.model.ts`: organization-scoped inspection, usage ledger, daily usage counter, case and report models.
- `backend/src/routes/business-inspection.routes.ts`: authenticated business routes.
- `backend/scripts/migrate-business-inspection.ts`: explicit index/collection migration.
- `backend/src/routes/index.ts`: mounts the business route family at `/api/business`.

## Verification source and limitations
Business verification checks only SIMTRACE internal `Device` records. The result is derived from device status, ownership-verification status, security hold, lock and active dispute flags. No GSMA, CEIR, carrier or external registry provider is connected by this implementation.

For legacy device records, the inspection resolves a matching device at creation time and stores only the matched device reference plus HMAC and masked identifier. It does not store raw IMEI in the inspection record.

## Organization authorization
Every business API request requires authentication and a persisted account. Organization context is selected using `X-SimTrace-Organization-Id` and must match an active `InstitutionalMember`. Inspection actions additionally require an active organization with current verified status. Owners and institutional administrators are elevated; other staff need explicit business permission strings.

## Known source gaps
- Existing commercial subscriptions use a PostgreSQL organization/membership identity, while the institutional business workspace uses MongoDB `InstitutionalPartner`/`InstitutionalMember`. No canonical, verified cross-store organization mapping was established. The implementation therefore uses an environment-configured operational daily cap, not a subscription entitlement or billing charge.
- No branch model or branch-scoped institutional authorization contract was found. `branchId` is reserved but branch selection is not enabled.
- No PDF generation dependency or existing business inspection PDF service was found in the backend manifest. Reports are persisted as private, organization-scoped report snapshots and the UI supports browser Print / Save as PDF. Server-side PDF generation remains outstanding.
- Customer and transaction references are optional opaque references only; there is no separate business customer/transaction service.
- Notification outbox acceptance is recorded; real SMS/email/push delivery and acknowledgement are not certified here.
