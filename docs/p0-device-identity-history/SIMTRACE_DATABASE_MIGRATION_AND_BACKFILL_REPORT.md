# Database Migration and Backfill Report

Status: migration script authored; not executed against MongoDB.

Run from `backend`: `npm run migrate:p0-device-identity-history` with `MONGO_URI` configured. The script creates collections/indexes idempotently and backfills only RepairJobs with an existing `deviceVerification.inspectionId` whose BusinessInspection matches both organization and branch and has `matchedDeviceId`. It never derives identity from masked IMEI, legacy SHA-256 serial hashes, customer data or approximate fingerprints. Existing records without a strong match remain unresolved. No destructive migration or historical hash rewrite is performed. Rollback is additive-field removal only after a backup and dependency review; do not drop observation, acknowledgment, receipt or snapshot collections once records exist.
