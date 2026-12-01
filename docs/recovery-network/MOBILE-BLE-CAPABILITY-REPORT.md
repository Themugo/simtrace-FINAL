# Mobile BLE implementation and capability report (workstream E)

## Dependency decision

| Option | Advertising | Scanning | Expo SDK 50 | Decision |
|--------|-------------|----------|-------------|----------|
| `react-native-ble-plx` (+ config plugin) | **No** (central role only) | Yes | Yes | Rejected. A protected device must advertise. |
| `react-native-ble-advertiser` | Yes | Yes | No config plugin. The native code is outdated (pre-Android 12 permissions). | Rejected. Unmaintained, and no Android 12+ permission model. |
| **Local Expo module `mobile/modules/simtrace-recovery-beacon`** | Yes | Yes, including Android PendingIntent background scans | Autolinked from `modules/`, like the existing installation-identity module | **Chosen.** A minimal surface (about 300 lines of native code) that matches the protocol exactly. It adds no third-party native dependency. |

The module needs an EAS development or production build. In Expo Go it is absent: `isAvailable` is false, and the app reports every capability as unavailable rather than simulating one.

## What is implemented

| Component | Files | Status |
|-----------|-------|--------|
| SIMTRACE-BEACON-V1 token derivation | `src/services/recoveryNetwork/beaconProtocol.ts` | **Implemented and verified.** It reproduces every shared vector in `docs/recovery-network/beacon-test-vectors.json` (jest), as the backend does (vitest). |
| Capability assessment | `src/services/recoveryNetwork/capabilities.ts` | **Implemented and verified** with unit tests across the Android, iOS, Expo Go and web cases. |
| Encrypted, bounded offline queue | `observationQueue.ts`, `secureStorage.ts` | **Implemented and verified.** AES-CBC with HMAC-SHA256 (encrypt-then-MAC). Keys are in the Keystore/Keychain. Maximum 500 items and 23 h age. One record per token per 5 min. Tamper detection. Cleared on withdrawal. |
| Signed upload with retry and offline handling | `uploader.ts`, `src/api/recoveryNetwork.ts` | **Implemented and verified** (unit tests). It uses SIMTRACE-REQ-V1 signed requests with the installation key. Exponential backoff honours `Retry-After`. `SCANNER_REVOKED`, `SCANNER_EXPIRED` and `SCANNER_NOT_AUTHORIZED` end participation and clear the queue. Signature or clock errors back off rather than revoke. |
| Orchestration | `service.ts`, `runtime.ts` | **Implemented and verified** (unit tests with injected platform). It covers secret provisioning once per credential, epoch-synchronised rotation, server-authoritative stop with secret deletion, consent-version echo, location attached only within ±2 min of the detection, and withdrawal that works offline. |
| Background sync | `runtime.ts` (`expo-task-manager` + `expo-background-fetch`) | **Implemented, not run on a device.** The OS decides the interval (15 min at best). |
| Android native | `modules/simtrace-recovery-beacon/android/*` | **Implemented, not compiled here.** The sandbox has no Android SDK. |
| iOS native | `modules/simtrace-recovery-beacon/ios/*` | **Implemented, not compiled here.** The sandbox has no Xcode. |
| Settings screen | `src/screens/recovery/RecoveryNetworkScreen.tsx` | **Implemented.** Type-checks cleanly and is included in the Android and iOS `expo export` bundles. Not exercised on a device. |

### Android native design
- **Advertising:**
  - non-connectable, low power, medium TX power;
  - no device name and no TX power level in the payload;
  - the advertisement carries the fixed marker UUID; the scan response carries the token UUID;
  - it restarts at every global epoch.
- **Foreground scanning:** `ScanCallback` with filters for the marker UUID **or** the local name `STB1` (compact iOS form).
- **Background scanning:**
  - `startScan(filters, settings, PendingIntent)` (Android 8+), delivered to the non-exported `BeaconScanReceiver`;
  - the receiver stores only service UUIDs, local name, RSSI and time — never the MAC — in a bounded buffer (300);
  - deliveries arriving after withdrawal are ignored.
- **Permissions:**
  - `BLUETOOTH_SCAN`, `BLUETOOTH_ADVERTISE` and `BLUETOOTH_CONNECT` on API 31+;
  - `ACCESS_FINE_LOCATION` for scanning on every API level. `neverForLocation` is deliberately **not** asserted: detections are uploaded with the phone's position, and the flag can filter beacon advertisements out of scan results.

### iOS native design
- **Advertising:** the compact form `[token UUID] + local name "STB1"`, in the foreground only. Advertising stops when the app enters the background, because iOS would move the token into the overflow area, where it cannot be read.
- **Foreground scanning:** unfiltered, so that compact-form beacons (which carry no marker) are found; every non-SIMTRACE advertisement is discarded natively.
- **Background scanning:** filtered on the marker UUID, so only full-form (Android) beacons are found. Results are buffered in a bounded store.
- **Info.plist:**
  - `NSBluetoothAlwaysUsageDescription`;
  - `UIBackgroundModes` gains `bluetooth-central` and `fetch`;
  - no `bluetooth-peripheral` mode is claimed.

## Platform limitations (blocked by platform; not worked around)

1. **iPhones are weak beacons.** iOS advertises custom service UUIDs only in the foreground, with about 28 bytes. A lost iPhone with the app closed advertises nothing usable, so it is found mainly through its own consented location reports (`/api/location`).
2. **iOS background scanning is restricted.** It works only for the fixed marker UUID, with OS-controlled delays and coalescing. It stops entirely if the user force-quits the app.
3. **Android background behaviour varies by manufacturer.** Doze, App Standby buckets and OEM task killers (Xiaomi, Huawei, Oppo, Samsung "sleeping apps") can stop PendingIntent scans and background fetch. The app reports `restricted_by_platform` when battery optimisation is active.
4. **MAC address rotation is OS-controlled.** Android normally uses a resolvable private address for non-connectable advertising, but the app cannot synchronise address changes with token rotation. A passive observer could link two consecutive tokens if the address persists across a rotation.
5. **Background fetch timing** is decided by the OS (minimum 15 min, often hours), so uploads may be delayed. Observations older than 23 h are dropped locally and never uploaded late.
6. **No guaranteed detection.** Detection needs a participant within Bluetooth range (typically under 30–50 m), Bluetooth on, and an OS that permits scanning at that moment. The UI says this in every relevant place.

## Physical-device testing — NOT PERFORMED (G4 blocked)

No physical Android or iOS device, Android SDK or Xcode was available in the development sandbox. G4 stays **open** until the following matrix has been run and recorded with build numbers, OS versions and timestamps:

| # | Scenario | Android 14 (Pixel) | Android 12–13 (Samsung/Xiaomi) | iOS 17 |
|---|----------|----|----|----|
| 1 | Advertise in the foreground; a second phone detects the token and the server resolves it (active case) | | | foreground only |
| 2 | Token changes at the epoch boundary; the previous token stops resolving after its window | | | |
| 3 | Background scan (app backgrounded 30 min) → buffered → uploaded by background fetch | | | marker only |
| 4 | Permissions denied or partially granted → capability report matches | | | |
| 5 | Battery saver on, or OEM "sleeping apps" → reported as restricted; observed behaviour recorded | | | n/a |
| 6 | Airplane mode → queue persists → uploads after reconnect; nothing older than 23 h is sent | | | |
| 7 | App killed and restarted, and the phone rebooted → scanner state restored; background scan resumes (Android `startOnBoot`) | | | force-quit stops |
| 8 | Withdraw participation offline → scanning stops, queue cleared; the server is told on reconnect | | | |
| 9 | Owner withdraws protection → app stops advertising and deletes the secret at next reconcile | | | |
| 10 | Battery drain over 24 h with scanning on (record %/h) | | | |

Build commands: `eas build --profile development --platform android|ios`. Before testing, set `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SOCKET_URL` to a staging backend with an active test case.
