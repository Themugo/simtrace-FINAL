# G0 — Foundation audit and baseline (recovery network programme)

Date: 2026-12-01. Branch: `recovery-network`, created from `master` at `3b476bd`.

## Foundation verification

| Item | Result |
|------|--------|
| Foundation ZIP | `SIMTRACE-DEPLOY-FIXES-20261201.zip` |
| SHA-256 | `1d7434b51116df6e58f09e9dfd6bf6a16b89002b5f5666527eba4bb3296afa2c`. This matches the expected value and was recomputed with `sha256sum`. |
| Git | HEAD `3b476bd` ("docs(deploy): deploy audit report…"). The working tree was clean before work began. |
| Handover reports read | - `docs/deploy/DEPLOY-AUDIT-20261201.md`<br>- `docs/device-enrollment/*` (E1–E7 handover, security assessment, API/data model)<br>- `backend/tests/legacy-pre-hardening/README.md` |

## Baseline (before any recovery-network change)

These were measured in the same sandbox at `3b476bd`. Results were identical under Node 22 and Node 24.

| Check | Baseline |
|-------|----------|
| Frontend `tsc --noEmit` | 0 errors |
| Root vitest (frontend) | 17 files passed; 66 tests passed, 4 skipped |
| Vite build | passes |
| Backend `tsc` / build | 0 errors / passes |
| Backend vitest | 326 tests passed, 0 failed. 22 MongoDB-backed files cannot start here: the `mongodb-memory-server` binary download is blocked by sandbox egress policy. They run in GitHub Actions. |
| Backend enrollment suite | 111 passed |
| Playwright (Chromium, system Chrome) | 36 passed, 4 skipped (live-backend acceptance) |
| `expo export --platform android` | passes |
| npm audit (root, backend; high gate) | passes |

Inherited failures, which were already failing at baseline and are not regressions:
- `validate:phase4-investigations`
- `validate:federated-operations-phase3`
- `validate:production-preflight` (BLOCKED only on Node ≠ 24)
- backend `test:sovereignty`, `audit:stage1d`, `test:stage1d-canonical`, `audit:stage1e2`
- mobile `tsc` (163 errors) and 4 mobile jest suites

## Canonical components (extend, never duplicate)

| Concern | Canonical component | Notes at baseline |
|---------|---------------------|-------------------|
| Device registry | `backend/src/models/device.model.ts` (`devices`) | Has an `imei` legacy field, `imeiHash` (HMAC), ownership verification, manager grants and status machine. |
| Identifier protection | `services/deviceIdentifier.service.ts` | HMAC-SHA256 with `DEVICE_IDENTIFIER_HMAC_KEY`. Luhn validation covers IMEI only; no typed validation for serial/EID/MEID. |
| Typed identifier observations | `models/deviceIdentifierObservation.model.ts` | Typed hashes, masked values and provenance. |
| Installation identity | `services/enrollment/*` (E1–E7) | ES256 installation keys, signed requests (`SIMTRACE-REQ-V1`), timestamp window, nonce store, rotation, revocation, attestation, risk engine and hash-chained ledger. |
| Recovery case | `models/lostDeviceReport.model.ts`, `routes/recovery.routes.ts` | Owner-only creation and one active case per device (partial unique index). Creation is **not transactional**: it creates the report, then updates the device, and deletes the report as compensation if that fails. There is **no legal-hold field**. |
| Detection telemetry | `models/deviceDetectionObservation.model.ts`, `services/deviceDetection.service.ts` | Validation exists, but **`integrityVerified` is taken from a caller-supplied `TrustedScanner`**. There is **no route, no scanner registry and no matching**. A **90-day TTL on `observedAt` would delete case-linked observations**. |
| Target-device location | `models/location.model.ts`, `routes/location.routes.ts` | Consent-gated, AES-256-GCM encrypted coordinates and legal hold per record. |
| Notifications | `models/notificationOutbox.model.ts`, `services/notification.service.ts` | Durable outbox; idempotency via `eventId`. |
| Evidence | `models/deviceEvidence.model.ts`, `evidenceCustody*` | Custody chain and malware-scanned evidence. |

## Defects and legacy surfaces identified (input to G1–G6)

1. Personal "My Detection Centre" (`app/personal/detection/page.tsx`) renders the federation participant workspace, not an owner recovery experience.
2. `app/community/page.tsx` publishes:
   - fabricated statistics ("14,821+" members, "891+" recovered);
   - raw IMEIs of public sightings;
   - free-text public locations.

   It calls `/api/community/*`, which is not mounted.
3. `app/recovery-network/page.tsx` creates "recovery cases" from a raw IMEI with fee/reward fields against `/api/recovery/cases*`. That endpoint is not part of the canonical recovery router; requests reach the canonical router and fail.
4. `backend/routes/community.ts`, `backend/routes/recovery.ts` and `backend/routes/networkEffects.ts` are not mounted, but remain in the tree:
   - a public sightings list, IMEI aggregation and "autonomous" recovery;
   - crowd/bounty/drone endpoints.
5. The detection-observation TTL conflicts with the evidence-retention requirement.
6. Loss-report activation is non-transactional, so a failure can leave the device and report inconsistent; compensation exists but is not atomic.

## Dependency map (recovery path, target state)

```
mobile app ─┬─ installation identity (E2 keys) ── signed requests ──► /api/enrollment/*
            ├─ beacon advertiser (rotating token) ◄── provisioned beacon secret ◄── /api/recovery-network/beacon/provision
            └─ scanner (opt-in) ── signed batch ──► /api/recovery-network/observations
                                                     │
            detectionSignature (enrollment verifySignedRequest + scanner registration)
                                                     ▼
            deviceDetection (validate) ► deviceDetectionMatching (token index ► credential ► device ► active LostDeviceReport)
                                                     │                      └─ unmatched ► telemetry only (no coordinates, TTL)
                                                     ▼
            deviceDetectionRisk (rate, travel, self-detection, reputation) ► recoverySighting (durable, encrypted, legal hold)
                                                     ▼
            notification outbox (idempotent, private) ► owner recovery centre (/personal/recovery)
```
