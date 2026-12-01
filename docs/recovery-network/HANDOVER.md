# Recovery network: implementation handover

**Branch:** `recovery-network`. It builds on the deploy-fixes foundation `3b476bd` (ZIP SHA-256 `1d7434b5…fa2c`).

**Start with:**
1. `ARCHITECTURE-AND-DATA-FLOW.md`
2. `RELEASE-GATES.md`
3. `SECURITY-PRIVACY-ASSESSMENT.md`

## Status at a glance

| Category | Items |
|----------|-------|
| **Implemented and verified** | - Recovery profiles and consent; installation binding; typed identifiers.<br>- Scanner identity, signed uploads, replay protection and lifecycle.<br>- Rotating beacon credentials, index and rotation job; detection intake, matching, risk and corroboration.<br>- Durable sightings, legal hold, retention; idempotent and throttled owner notifications.<br>- Owner recovery centre (web); public explainer.<br>- Legacy route retirement.<br>- Institutional fail-closed contracts.<br>- Mobile protocol, queue, uploader, capability report and orchestration (JS). |
| **Implemented, CI-pending** | - Loss-report transaction on a replica set.<br>- Migrations 0001–0004 apply and rollback (MongoDB suite). |
| **Implemented, not tested** | - Android and iOS native BLE module (not compiled here).<br>- Mobile background task on devices.<br>- Recovery-network screen on devices. |
| **Designed, not implemented** | - KMS adapter for the beacon KEK.<br>- KEK rotation tooling.<br>- Retirement of the raw `devices.imei` column.<br>- Institutional evidence ingestion endpoints (contracts only). |
| **Blocked by platform** | - iOS background advertising (foreground-only compact form).<br>- iOS background scanning (marker-filtered, OS-delayed).<br>- OEM background killers; Android address rotation. |
| **Blocked by external credentials or approvals** | - Physical device lab and EAS credentials (G4).<br>- Institutional partners (G8). |
| **Awaiting independent certification** | G6: pentest, DPIA, KEK custody review. |

## Deploying

**1. Backend (Render, Railway or Docker).** In addition to the existing variables, provide:
- `RECOVERY_BEACON_KEK_FILE` pointing at a **secret file** containing 64 hex characters (`openssl rand -hex 32`).
  - Render: Dashboard → Environment → Secret Files → `recovery_beacon_kek`. `render.yaml` already points `RECOVERY_BEACON_KEK_FILE` at `/etc/secrets/recovery_beacon_kek`.
  - Docker or Kubernetes: mount it as a secret.
  - Never put it in an environment variable in production; it is refused there.
  - Without it, operations that need beacon keys (provisioning, matching, participant digests) fail closed with `RECOVERY_KEY_PROVIDER_UNAVAILABLE`, and the worker does not start.
- MongoDB must be a **replica set** (Atlas is) for transactional loss reports.

**2. Migrations.** Follow `MIGRATIONS.md`:
1. Take a backup.
2. Run `npm run migrate:recovery-network` (dry run).
3. Review the report.
4. Run `npm run migrate:recovery-network -- --apply --backup-confirmed=<snapshot-id>`.
5. Optionally run 0004 with `--notify-owners`, and later with `--redact-legacy-raw`.

**3. Web.** No new environment variables. New routes:
- `/personal/recovery` (also `/personal/detection`);
- `/recovery-network` (also `/community`).

**4. Mobile.** A new local native module is autolinked from `mobile/modules/simtrace-recovery-beacon`.
- It needs an EAS development or production build (not Expo Go).
- `app.json` declares the BLE permissions, `NSBluetoothAlwaysUsageDescription` and the `bluetooth-central` and `fetch` background modes.
- Store review: explain the Bluetooth and background location use, which is opt-in. Play Store: complete the background-location declaration for the scanning feature.

## Operating

**Admin endpoints:**
- `GET /api/admin/recovery-network/summary` (aggregates only);
- `GET /api/admin/recovery-network/cases/:caseId/sightings` (admin or assigned reviewer, audited);
- `POST /api/admin/recovery-network/cases/:caseId/legal-hold`, and `…/legal-hold/release` (each with a reason).

**Scanner suspension and revocation:** `POST /api/admin/recovery-network/scanners/:scannerId/suspend`, `…/reinstate` or `…/revoke`, each with a reason (audited). Suspended phones back off for 6 h; revoked or expired phones stop and clear their queue.

**Consent text change:** bump `consentVersion` in `defaultRecoveryNetworkConfig()`. Existing participants must renew, and new joins must show the new text.

**KEK rotation (manual until a KMS adapter exists):**
1. Mount the new KEK alongside the old one.
2. Re-wrap all `device_beacon_credentials.wrappedSecret` values with a one-off script.
3. Rebuild `beacon_token_index` (the next rotation job run does this).
4. Remove the old KEK.

Index and participant-digest keys change with the KEK, so participant digests of open sightings will no longer correlate across the rotation. Rotate between pilot phases.

## Next steps, in order

1. **CI:** push the branch, open a PR and confirm the first green `backend.yml` run, including `recovery-network.mongo.integration.test.ts` and migrations.
2. **Staging:**
   - provision the KEK secret file;
   - run migrations as a dry run, then apply;
   - run `e2e/recovery-network.spec.ts` against staging with `API_BASE_URL` and a real case.
3. **G4:** EAS development builds; run the physical-device matrix in `MOBILE-BLE-CAPABILITY-REPORT.md`; fix native compile issues found.
4. **G6:** commission a pentest and a DPIA; decide the KEK custody (KMS); plan `devices.imei` retirement.
5. **G7:** a bounded pilot with test devices and recruited participants. Report only measured results.

## Change history

`git log 3b476bd..HEAD`:

| Commit | Summary |
|--------|---------|
| `c780656` | G0 foundation audit, baseline and dependency map |
| `94e3cb4` | Recovery profiles, scanner identity and rotating beacon credentials |
| `67ce281` | Detection intake, matching, durable sightings and evidence retention |
| `667179c` | Functional, unit and MongoDB integration suites |
| `4af70d4` | Versioned migrations 0001–0004 with dry run, backup gate and rollback |
| `20f2319` | Owner recovery centre (web) |
| `6a62944` | Mobile BLE beacon, opt-in scanning, signed queue and settings screen |
| `2c11c54` | Legacy retirement; fail-closed institutional contracts; Render KEK declaration |
| `2b35e2c` | Browser owner journey; canonical refs restored on detection telemetry |
| (this commit) | Reports: architecture, security and privacy, release gates, change register, handover |

The file-level register is in `CHANGE-REGISTER.md`.
