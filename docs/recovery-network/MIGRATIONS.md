# Recovery-network database migrations (0001–0004)

Location: `backend/migrations/recovery-network/`. Run all four in order with `npm run migrate:recovery-network -- <flags>` (rollback runs them in reverse), or run one with `npx tsx migrations/recovery-network/000N-*.ts <flags>`.

| Flag | Effect |
|------|--------|
| *(none)* | **Dry run.** Runs the pre-migration audit and prints the planned changes. Writes nothing, including no `schema_migrations` row. |
| `--apply --backup-confirmed=<label>` | Performs the migration. It is refused without a backup label. |
| `--rollback` | Reverses only what the migration added. See each migration's limits below. |
| `--json` | Writes a machine-readable report to stdout. |

Every non-dry run writes a row to `schema_migrations` containing:
- the mode;
- the backup label;
- pre-audit counts;
- reconciliation counts;
- post-migration index and integrity checks.

## Before `--apply`

1. Confirm the target is a **replica set** (Atlas clusters are). Recovery-network writes use transactions (`services/recoveryNetwork/transactions.ts`). On a standalone `mongod` they fall back to compensating writes and log a warning that atomicity is degraded, so production must run on a replica set.
2. Take a backup and verify you can restore it:
   - Atlas: an on-demand snapshot. Note its id and use it as the `--backup-confirmed` label.
   - Self-managed: `mongodump --uri "$MONGO_URI" --gzip --archive=simtrace-pre-rn-$(date +%F).gz`. Test the restore into a scratch database with `mongorestore --nsFrom 'simtrace.*' --nsTo 'restorecheck.*'`.
3. Run each migration as a dry run first and review its report:
   - duplicates (`duplicateActiveCredentials`, `duplicateLiveScannerInstallations`, `duplicateProfileDevices`) must be empty;
   - legacy counts must match expectations.
4. Make sure `DEVICE_IDENTIFIER_HMAC_KEY` is the production key. 0004 writes keyed hashes; a wrong key produces hashes that never match.

## What each migration does

| Migration | Apply | Rollback |
|-----------|-------|----------|
| 0001 recovery profiles | Creates `device_recovery_profiles` and its indexes. Adds legal-hold indexes on `lost_device_reports`. Rewrites no documents. | Drops the added indexes. Drops the collection only if it is empty and `--drop-empty` is given. |
| 0002 scanners and beacons | Creates `detection_scanners`, `device_beacon_credentials` and `beacon_token_index`. Replaces the 90-day TTL on `device_detection_observations.observedAt`, which could delete case evidence, with `telemetry_ttl` on `telemetryExpiresAt`. Unlinked observations are anchored at observedAt + 90 days (unchanged retention); case-linked observations are un-anchored **before** the old TTL is dropped. | Drops the added indexes. Restores the `observedAt` TTL **only if no case-linked observation exists**; otherwise it reports `ttlRestored: false`. |
| 0003 recovery sightings | Creates `recovery_sightings` with **no TTL** and verifies that none exists. | Refuses to drop a collection that holds sightings. |
| 0004 identifier protection and legacy retirement | Archives every legacy `sightings` and `recoverycases` row to `legacy_recovery_archive`. Each row holds the keyed IMEI hash and mask (never the raw IMEI), the canonical device and case match, a disposition and a provenance digest. With `--notify-owners`, verified owners of `owner_action_required` cases are asked through the notification outbox to re-report. Legacy cases are **never** auto-converted into `LostDeviceReport`s, because that needs the verified owner's own confirmation. | Deletes only this migration's archive rows. |
| 0004 phase B: `--apply --redact-legacy-raw` | Replaces raw IMEIs in the legacy collections with the mask and the keyed hash. | **Irreversible** except from the backup. |

## Post-migration integrity audit

Each report's `postAudit` lists missing indexes, which must be empty. 0004 also reports:
- `archiveRowsWithRawImei`, which must be 0;
- `legacyRawImeiRemaining`, which is 0 after phase B.

Re-running is safe: archive rows are upserted by `source:legacyId`, and index creation is idempotent.

## Deliberately not done (blocked)

- `devices.imei` is **not** removed. Registration, its unique index and existing consumers (registration, ownership transfer, institutional lookups) still read the raw field. Retiring it requires those paths to move to `imeiHash` first. That work is tracked as a G6 item in `RELEASE-GATES.md`.
- No legacy data is deleted. The legacy collections remain until a separate retention decision is approved.

## Verification status

The migration suite (`__tests__/recovery-network/recovery-network.mongo.integration.test.ts`) runs on a single-node `MongoMemoryReplSet`. It covers:
- refusing `--apply` without a backup label;
- the dry run writing nothing;
- TTL replacement and reconciliation;
- the rollback refusing to restore an evidence-deleting TTL;
- hash-only archiving, redaction, and rollback.

It **could not run in the development sandbox**: the MongoDB binary download is blocked by egress policy. It runs in GitHub Actions (`backend.yml`). The migrations are type-checked by `npm run type-check` through `tsconfig.migrations.json`.
