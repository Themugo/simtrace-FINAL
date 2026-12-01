# Recovery network: release-gate certification report

A gate is **passed** only when its evidence exists and has been reviewed. Engineering self-review is recorded here. Independent review is a separate requirement wherever the gate demands it.

Status vocabulary:
- **Implemented and verified**: code is present, and its tests ran and passed in the development sandbox.
- **Implemented, CI-pending**: code and tests are present, but the tests need MongoDB, which the sandbox cannot download (egress policy). They run in GitHub Actions `backend.yml`.
- **Implemented, not tested**: code is present, with no executed test of that layer.
- **Blocked**: by platform, by external credentials or approvals, or awaiting independent certification.

| Gate | Status | Evidence | Outstanding |
|------|--------|----------|-------------|
| **G0** Foundation audit and baseline | **Passed (self-reviewed)** | `G0-foundation-baseline.md`: ZIP SHA-256 verified, baseline recorded, inherited failures separated, dependency map | — |
| **G1** Canonical device and ownership integrity | **Implemented and verified** | Recovery profiles on the canonical `devices`; verified-owner-only protection; device's own installation binding; typed identifier validation; protected identifier check. [B] 4 tests, unit "typed identifier validation" | Raw `devices.imei` retirement (blocked on registration-path migration) |
| **G2** Recovery case and durable evidence | **Implemented and verified**; **CI-pending** for the transaction and migration paths | Transactional loss report (`withRecoveryTransaction`), legal holds, no-TTL sightings, retention after closure. [B] evidence/legal-hold tests; [BM] replica-set transaction and migrations 0001–0004 | First green CI run of `recovery-network.mongo.integration.test.ts`; production must run on a replica set |
| **G3** Scanner and beacon trust | **Implemented and verified** | ES256 signed requests, nonce and timestamp replay protection, scanner lifecycle, beacon rotation, expiry and index, shared protocol vectors (backend and mobile), risk and corroboration controls. [B] 21 tests; [M] 5 vector tests | Independent cryptographic review (part of G6) |
| **G4** Mobile capability and physical-device verification | **Blocked by platform availability.** JS layer implemented and verified; native layer implemented, not compiled or tested | [M] 16 recovery-network tests; Android and iOS `expo export` bundles include the code; `MOBILE-BLE-CAPABILITY-REPORT.md` | EAS builds, then the 10-scenario physical matrix on Android 14, Android 12–13 (OEM) and iOS 17; battery measurements |
| **G5** Owner recovery centre and notification verification | **Implemented and verified** (against an API double); end-to-end against a live backend pending | [W] 7 recovery-centre tests and 2 public-page tests; [E] owner journey (consent → report → sighting → notification → map → revocation); [B] notification idempotency and throttling | Run the journey against staging with a real case and outbox delivery (email/push) |
| **G6** Security and privacy certification | **Awaiting independent certification** | `SECURITY-PRIVACY-ASSESSMENT.md` (self-assessment) | Independent pentest; DPIA (Kenya DPA 2019); KEK custody review; resolve findings 2–6 |
| **G7** Controlled real-world pilot | **Not started; blocked by G4 and G6** | — | Pilot plan: opt-in participants, a bounded area, test devices only, consented cases, success metrics recorded from real data |
| **G8** Institutional integration readiness | **Contracts designed and fail-closed; blocked by external approvals** | `INSTITUTIONAL-READINESS.md`; `institutionalSources.ts` with tests | Partner agreement, legal authority, credentials, signed test evidence and release approval, per partner |

## Verification run (this delivery)

All runs below are from the development sandbox on 2026-12-01.

| Check | Result |
|-------|--------|
| Backend `npm run type-check` (`src` + migrations) | 0 errors |
| Backend build | passes |
| Backend vitest (all) | **387 passed, 0 failed**. 23 MongoDB-backed files cannot start in the sandbox, because the binary download is blocked; they run in CI. |
| Backend recovery-network suites | 71 passed, 0 failed. 7 not run (the MongoDB replica-set file). |
| Backend `npm audit` (prod and full, high gate) | pass |
| Frontend `tsc` / vitest / Vite build | 0 errors / **75 passed**, 4 skipped / passes |
| Playwright (Chromium) | **38 passed**, 4 skipped (live-backend acceptance) |
| Mobile jest | recovery-network, beacon and installation suites: **22 passed**. 4 pre-existing failing suites unchanged (authSlice, notificationService, offlineService, PremiumCard). |
| Mobile `expo export` Android / iOS | both pass |
| `validate:*` | All pass except three inherited failures: `phase4-investigations`, `federated-operations-phase3`, and `production-preflight` (BLOCKED only on Node ≠ 24 in the sandbox; passes on Node 24). `device-detection-foundation` regressed during this programme and was **fixed**. |

## Inherited failures (unchanged, not regressions)

- `validate:phase4-investigations`
- `validate:federated-operations-phase3`
- backend `test:sovereignty`, `audit:stage1d`, `test:stage1d-canonical`
- `audit:stage1e2`: 14 occurrences, the same count as the foundation
- mobile `tsc`: 37 errors, none in recovery-network files
- the 4 mobile jest suites listed above
