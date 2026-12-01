# Recovery network: architecture and data flow

The recovery network is a hybrid system:
- the device reports its own location when the owner consents;
- other phones detect the device's opt-in, rotating Bluetooth beacon (crowd-sourced);
- institutional sources may be added later, behind gates.

All of it is built **on the existing canonical components**:
- device registry (`devices`);
- `LostDeviceReport`;
- enrollment installation identity (E1–E7);
- notification outbox;
- encrypted location records;
- evidence custody.

No second registry, identity system or notification framework was created.

## Components

| Layer | Component | Role |
|-------|-----------|------|
| Canonical device | `models/device.model.ts`, `services/deviceIdentifier.service.ts` | Device of record. Keyed IMEI hash (`imeiHash`) and typed identifier validation (IMEI Luhn, serial, EID, MEID). |
| Recovery profile | `models/deviceRecoveryProfile.model.ts`, `services/recoveryProfile.service.ts` | One per device and owner. Covers versioned "crowd-findable" consent, the owner-verification method, the bound installation (the device's own app) and the notification preference. Owners can withdraw. |
| Installation identity | `services/enrollment/*` (existing) | ES256 hardware-held keys. `SIMTRACE-REQ-V1` signed requests (timestamp, nonce, body digest), revocation and attestation. |
| Beacon credentials | `models/deviceBeaconCredential.model.ts`, `services/deviceBeacon.service.ts`, `jobs/deviceBeaconRotation.job.ts` | A 32-byte secret per device and key version, issued once to the bound installation and stored server-side only as an AES-256-GCM envelope. Expiry is 180 days with a 24 h grace period; rotation and revocation are supported. |
| Token index | `beacon_token_index` (in the credential model) | `HMAC(indexKey, token)` for each epoch, kept **only for devices with an active case** (−24 h / +2 h window). It is deleted when the case closes. |
| Key protection | `services/recoveryNetwork/keyProvider.ts` | The KEK comes from a secret file (`RECOVERY_BEACON_KEK_FILE`). Index and participant-digest keys are HKDF-derived. Without the file the network is fail-closed. |
| Scanners | `models/detectionScanner.model.ts`, `services/detectionScanner.service.ts`, `services/detectionSignature.service.ts` | Opt-in registration bound to an installation. Covers consent version, background capability, 180-day expiry, renewal, withdrawal, suspension, revocation and an hourly limit. |
| Intake | `routes/deviceDetection.routes.ts`, `services/deviceDetection.service.ts`, `models/deviceDetectionObservation.model.ts` | Signed batches of up to 50. Validation covers token format, time window (24 h old / 5 min future), coordinates, and rejection of caller integrity flags and raw identifiers. Duplicates are detected by `eventRef`. |
| Matching and risk | `services/deviceDetectionMatching.service.ts`, `services/deviceDetectionRisk.service.ts`, `jobs/deviceDetectionProcessing.job.ts` | Lookup chain: token digest → index → credential → device → active case with network search → active profile. Risk checks cover self-detection, impossible travel (above 70 m/s), mocked or inaccurate positions (accuracy above 2 km), observations from before the case, and single-observation confidence capped at 0.7. |
| Sightings (evidence) | `models/recoverySighting.model.ts`, `services/recoverySighting.service.ts` | Grouped by case, 10-minute bucket and cell. Positions are encrypted. Corroboration requires at least 2 distinct **people**, not installations. There is no TTL; retention runs after case closure and is blocked by legal holds. |
| Loss report | `routes/recovery.routes.ts`, `services/recoveryNetwork/transactions.ts`, `services/recoveryNetwork/hooks.ts` | Report creation and device update run in one MongoDB transaction on a replica set (compensating writes otherwise). Hooks start and stop network search. |
| Notifications | existing `notificationOutbox` through `recoverySighting.notifyOwnerOfSighting` | Idempotent per sighting state. Candidate alerts are throttled to one per 15 min per case. Participants are never identified. |
| Worker | `workers/recoveryNetwork.worker.ts` | Beacon-index rotation every 5 min and detection processing every 60 s. It does not start without the KEK. |
| Institutional (H) | `services/recoveryNetwork/institutionalSources.ts` | Contracts with an empty registry and a five-gate, fail-closed activation check. |
| Web | `app/personal/recovery/page.tsx` (`/personal/recovery`, `/personal/detection`), `app/recovery-network/page.tsx` (`/recovery-network`, `/community`) | Owner recovery centre and the public explainer. |
| Mobile | `mobile/src/services/recoveryNetwork/*`, `mobile/modules/simtrace-recovery-beacon`, `RecoveryNetworkScreen` | Advertiser, opt-in scanner, encrypted queue, signed uploads and capability report. |
| Migrations | `backend/migrations/recovery-network/0001–0004` | Profiles, scanners and beacons (including TTL correction), sightings, and legacy archive and redaction. |

## Data flow

```
 OWNER (web)                     PROTECTED DEVICE (app)                 PARTICIPANT PHONE (app, opt-in)
 ─────────────                   ──────────────────────                 ───────────────────────────────
 consent v.N + installationId ─► PUT /recovery-network/devices/:id/protection
                                  signed POST /beacon/credentials ──► secret (once) → Keystore/Keychain
                                  advertise token(epoch) = HMAC(secret, V1‖ver‖epoch)[0..16]
                                  (Android: marker UUID + token UUID; iOS: token UUID + "STB1", foreground)
 POST /recovery/reports ──► LostDeviceReport (txn) ──► hook: network search on ─► token index (active cases only)
                                                                         hears beacon ─► encrypted queue
                                                                         signed POST /observations (batch ≤50)
                                                     verify ES256 + nonce + timestamp + scanner status/limits
                                                     validate ─► observation (pending, position sealed)
                                     processing job ─► token digest ∈ index? ── no ─► unmatched: position discarded,
                                                     │                               7-day telemetry TTL, no sighting
                                                     yes ─► credential ─► device ─► active case + network search
                                                            ─► risk controls ─► RecoverySighting (no TTL; legal hold)
                                                            ─► outbox notification (idempotent, throttled)
 GET /recovery-network/devices, /cases/:id/sightings ◄── owner view: ~150 m cell centre + uncertainty, labels
 GET /admin/recovery-network/cases/:id/sightings     ◄── admin / assigned reviewer: precise, audited
 case closed ─► index deleted, network search off, retention clock starts (365 d), unless legal hold
```

## Data classification and retention

| Data | Where | Protection | Retention |
|------|-------|------------|-----------|
| Beacon secret | Server: `device_beacon_credentials.wrappedSecret`. Device: Keystore/Keychain. | AES-256-GCM under the KEK (secret file). Sent to the device once. | Credential life of 180 days plus 24 h grace. |
| Token index | `beacon_token_index` | Keyed digest; no raw tokens. | Active cases only; deleted at closure. |
| Unmatched observation | `device_detection_observations` | No position kept. | 7 days (TTL on `telemetryExpiresAt`). |
| Matched observation / sighting | observations and `recovery_sightings` | Position AES-256-GCM. Owner view coarsened. | No TTL. Deleted 365 days after case closure; never while on legal hold. |
| Scanner identity | `detection_scanners` | Never exposed to owners. Participant digest is an HMAC of the account id. | Until revoked or expired, plus audit. |
| Legacy sightings and cases | `legacy_recovery_archive` (0004) | Keyed hash and mask only. | Pending a separate retention decision. |
