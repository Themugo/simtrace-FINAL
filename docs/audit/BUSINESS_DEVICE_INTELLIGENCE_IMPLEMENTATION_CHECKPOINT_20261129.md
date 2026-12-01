# Business Device Intelligence — Implementation Checkpoint

Date: 2026-11-29  
Foundation archive SHA-256: `de75e448f6569a56a193a30ad79d5f329f75caa97dc1f03aa844d767bc10f532`

## Implemented in source
- New organization-scoped business inspection domain models.
- Organization/day operational usage counter and unique idempotency ledger.
- Business inspection case model with unique organization/inspection constraint.
- Private report snapshot model.
- Authenticated `/api/business` router mounted in the active API registry.
- Active membership, current verification and organization status checks for inspection actions.
- Permission checks for create, read, verify, report and case operations.
- Manual IMEI validation, HMAC hashing and masking using the existing identifier service.
- Internal Device lookup resolved at inspection creation and retained as a device reference; raw IMEI is not stored in the inspection record.
- Verification result classification for no adverse internal record, lost, stolen, suspicious, disputed, restricted and incomplete.
- Idempotent inspection creation and verification usage ledger.
- Atomic draft-to-verifying claim to reduce concurrent duplicate verification.
- Organization-scoped inspection list and detail.
- Case creation on flagged verification, case list and audited case updates.
- Notification outbox enqueue for flagged inspection results.
- Organization-scoped report snapshots and report retrieval.
- Business dashboard metrics from persisted inspection/case/usage data.
- Business Workstation inspection form, verification, history, report preview/print and case screens.
- Business staff invitation permission allowlist extended for business workflow permissions.
- Explicit index migration script and package command.

## Usage and billing boundary
The implementation enforces `BUSINESS_INSPECTION_DAILY_LIMIT` (default 20) as an operational daily cap. This is not represented as a subscription allowance or a billable entitlement.

The existing commercial subsystem uses PostgreSQL organizations, while Business Workstation organizations use MongoDB `InstitutionalPartner`. No verified mapping between these organization identities was found in the source. Commercial plan/entitlement binding is therefore BLOCKED pending an approved canonical organization mapping. No prices or subscription limits have been invented.

## Reports boundary
Reports are persisted as private organization-scoped snapshots. The workstation supports browser Print / Save as PDF. A server-side PDF engine/private object-storage download service was not present in the backend dependencies inspected; server-generated PDF remains outstanding.

## External verification boundary
The verification source is SIMTRACE internal Device records only. GSMA, CEIR, carrier or other external registry checks are not connected.

## Branch and customer boundary
No canonical business branch model or branch-level RBAC was found. Branch selection is not enabled. Customer and transaction values are optional references only; a separate customer/transaction service is not implemented.

## Migration / deployment preparation
After configuring the backend environment and taking a database backup, run:
```bash
cd backend
npm run migrate:business-inspection
```
The migration creates the new business inspection collections and indexes. It is non-destructive, but must be run against the intended MongoDB deployment before enabling the feature. Set `BUSINESS_INSPECTION_DAILY_LIMIT` to the desired operational cap; default is 20 per organization per UTC day.

## Validation evidence
- Business device intelligence static audit: 20/20 PASS.
- Business workstation static audit: 16/16 PASS.
- Institutional static audit: 31/31 PASS.
- Platform workspace route audit: 5/5 PASS.
- Enterprise governance honesty audit: 10/10 PASS.
- Total static checks: 82/82 PASS.

## Not run / blocked
- Backend TypeScript build: blocked because `@types/node` and project dependencies are not installed.
- Frontend production build: blocked; Vite executable/dependencies are unavailable in this environment.
- Backend Vitest/integration tests: not run.
- MongoDB migration/index creation: not run; no disposable MongoDB connection supplied.
- Browser E2E: not run.
- Actual SMS/email/push delivery: not verified.
- Cross-tenant live security tests: not run.

## Release classification
PARTIAL — source implementation checkpoint. Not production-certified. Run the migration and complete dependency/runtime verification before staging or production.
