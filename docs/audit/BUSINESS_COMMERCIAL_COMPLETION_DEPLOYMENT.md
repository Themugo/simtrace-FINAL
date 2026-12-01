# Business Commercial Completion — Deployment Notes

## Prerequisites
- PostgreSQL schema already migrated through the existing SIMTRACE commercial migrations.
- MongoDB replica set/cluster for production Mongoose operations.
- Node dependencies installed using a regenerated and reviewed backend lockfile.
- Backups of both databases.
- A private persistent encrypted volume for generated PDFs.

## PostgreSQL
Apply `supabase/migrations/20261129010000_business_commercial_completion.sql` through the existing Supabase migration process.

## MongoDB
```bash
cd backend
npm run migrate:business-inspection
```

## Environment
```env
BUSINESS_REPORT_STORAGE_DIR=/var/lib/simtrace/private-business-reports
```
The directory must be writable only by the backend service account, backed up, and excluded from static web hosting.

## Commercial plan configuration
A Super Admin must create an organization mapping after reviewing the institutional registration evidence and confirming the commercial organization. Plans must have explicit feature entitlements:
- `business.device_verification`
- `business.report_generation`

Feature quantities must come from the actual approved commercial plan. This implementation does not create prices or allowances.

## Mapping API
- `GET /api/business/admin/organization-mappings` (platform admin visibility)
- `POST /api/business/admin/organization-mappings` (Super Admin only)
- `PATCH /api/business/admin/organization-mappings/:mappingId/status` (Super Admin only)

## Branch API
- `GET /api/business/branches`
- `POST /api/business/branches`
- `PATCH /api/business/branches/:branchId`

Set `branchIds` on institutional memberships to apply branch-level data visibility. Review legacy members with empty branch scope before enabling branch separation.

## Report PDF
- `GET /api/business/reports/:reportId/download`
- PDFs are generated server-side and stored privately on local persistent disk.
- Do not place the storage directory under `public`, `dist`, or a static web root.

## External provider
The adapter contract is present but no live provider is registered. Add a concrete adapter only after contractual approval, official sandbox credentials, production credentials and response-authenticity validation are available.

## Notifications
The existing outbox and delivery pipeline is reused. Existing acknowledgement endpoint is `POST /api/notifications/alerts/:id/acknowledge`. Email provider acceptance and Expo push tickets/receipts are not the same as guaranteed recipient delivery. SMS/email/push sandbox and production tests remain necessary.

## Release gate
This archive is a source implementation checkpoint, not production certification. Run lockfile install, typechecks, builds, MongoDB/PostgreSQL migrations, integration tests, branch/cross-tenant security tests, PDF download tests and provider/notification sandbox tests before release.
