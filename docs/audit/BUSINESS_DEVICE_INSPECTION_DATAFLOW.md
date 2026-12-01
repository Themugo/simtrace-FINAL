# Business Device Inspection — Dataflow

## Create inspection
Business Workstation → `POST /api/business/inspections` → authenticate → persisted account → resolve selected organization → active membership + verified/active organization + `business.inspection.create` → normalize and validate identifier → HMAC hash and mask → resolve matching internal Device record reference → create BusinessInspection → AuditLog.

## Verify inspection
Business Workstation → `POST /api/business/inspections/:id/verify` → organization context and `business.verification.execute` → atomically claim draft inspection as `verifying` → consume organization daily operational allowance → create unique usage ledger entry → query only matched internal Device record → classify result → persist verification result and inspection status → audit → create case and enqueue notification for flagged outcomes.

## Reports
Business Workstation → `POST /api/business/inspections/:id/reports` → organization membership and `business.report.generate` → load inspection within organization → create report snapshot containing only business-permitted data → audit. Report retrieval requires `business.report.read` and matching organization.

## Cases
Flagged verification → create case in the same organization → enqueue notification through existing notification outbox. Case list and updates are filtered by organization. Closing requires a resolution reason.

## Usage
Daily operational cap is enforced with an atomic organization/day counter and unique organization/inspection/idempotency ledger key. It is not a subscription billing entitlement. Commercial entitlement mapping remains blocked until the PostgreSQL and MongoDB organization identities are reconciled through an approved canonical mapping.

## Privacy
No owner name, phone, family, location or plaintext IMEI is returned to the business. Business inspection records retain a masked identifier, HMAC and internal device reference.
