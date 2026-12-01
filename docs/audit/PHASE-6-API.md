# Phase 6 Evidence API Notes

All endpoints below are mounted under the authenticated `/api/devices` router and inherit authentication and persisted-account middleware.

## Upload idempotency

`POST /:deviceId/evidence/upload-intent` requires an `Idempotency-Key` header (12–128 characters). A repeated equivalent request reuses the existing evidence ID and, while the upload is still pending, requests a renewed provider upload URL for the same object key. Reusing the key for different evidence metadata returns `409 IDEMPOTENCY_KEY_CONFLICT`.

## Custody history

`GET /:deviceId/evidence/:evidenceId/custody`

Returns the authorized evidence record's custody sequence, head hash and ordered custody events. The access is also recorded in the existing device audit log and appended to custody history as `VIEWED`.

## Verify custody

`POST /:deviceId/evidence/:evidenceId/verify-custody`

Recomputes each event hash and validates sequence continuity, previous-event linkage and the stored head. Returns `valid`, event count, verified sequence, calculated/stored head and failure descriptions.

## Export manifest

`POST /:deviceId/evidence/:evidenceId/export-manifest`

Requires an available, clean evidence record and `EVIDENCE_MANIFEST_PRIVATE_KEY`. Appends an `EXPORTED` event, returns canonical manifest data and an Ed25519 signature with the public SPKI key. It does not bundle original file bytes.

## Legal hold

`PATCH /:deviceId/evidence/:evidenceId/legal-hold`

Admin/super-admin only. Body: `{ "active": true|false, "reason": "..." }`. A reason of at least 10 characters is required. State changes are custody-logged and written to the existing audit log.

## Migration

`npx tsx backend/scripts/migrate-phase6-evidence-custody.ts`

Requires `MONGO_URI`. Creates the custody collection/indexes and initializes legacy evidence metadata. Run on a backup and validate on staging first.

## Retention

`npx tsx backend/scripts/retain-phase6-evidence.ts` performs a dry run. Add `--execute` only after reviewing candidates and configuring the real private storage provider. Active legal holds and devices with active disputes are excluded.
