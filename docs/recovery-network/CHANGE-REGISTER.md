# Recovery network: file-level change register

Range `3b476bd..HEAD` (foundation → this delivery). 104 files changed, 7375 insertions(+), 534 deletions(-).

Generated from `git diff --name-status -M`; regenerate with the same range after further changes.

## Backend source

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `backend/src/jobs/deviceBeaconRotation.job.ts` | added | 22 | 0 | 67ce281 |
| `backend/src/jobs/deviceDetectionProcessing.job.ts` | added | 15 | 0 | 67ce281 |
| `backend/src/models/detectionScanner.model.ts` | added | 43 | 0 | 94e3cb4 |
| `backend/src/models/deviceBeaconCredential.model.ts` | added | 58 | 0 | 94e3cb4 |
| `backend/src/models/deviceDetectionObservation.model.ts` | modified | 38 | 7 | 2b35e2c |
| `backend/src/models/deviceRecoveryProfile.model.ts` | added | 35 | 0 | 94e3cb4 |
| `backend/src/models/lostDeviceReport.model.ts` | modified | 18 | 0 | 67ce281 |
| `backend/src/models/recoverySighting.model.ts` | added | 56 | 0 | 67ce281 |
| `backend/src/routes/deviceDetection.routes.ts` | added | 223 | 0 | 67ce281 |
| `backend/src/routes/index.ts` | modified | 6 | 0 | 67ce281 |
| `backend/src/routes/recovery.routes.ts` | modified | 49 | 31 | 67ce281 |
| `backend/src/server.ts` | modified | 3 | 0 | 67ce281 |
| `backend/src/services/detectionScanner.service.ts` | added | 176 | 0 | 94e3cb4 |
| `backend/src/services/detectionSignature.service.ts` | added | 59 | 0 | 94e3cb4 |
| `backend/src/services/deviceBeacon.service.ts` | added | 179 | 0 | 94e3cb4 |
| `backend/src/services/deviceDetection.service.ts` | modified | 112 | 26 | 2b35e2c |
| `backend/src/services/deviceDetectionMatching.service.ts` | added | 113 | 0 | 67ce281 |
| `backend/src/services/deviceDetectionRisk.service.ts` | added | 81 | 0 | 67ce281 |
| `backend/src/services/deviceIdentifier.service.ts` | modified | 63 | 0 | 94e3cb4 |
| `backend/src/services/enrollment/store.ts` | modified | 21 | 1 | 94e3cb4 |
| `backend/src/services/recoveryNetwork/beaconProtocol.ts` | added | 74 | 0 | 6a62944 |
| `backend/src/services/recoveryNetwork/context.ts` | added | 147 | 0 | 94e3cb4 |
| `backend/src/services/recoveryNetwork/geo.ts` | added | 60 | 0 | 94e3cb4 |
| `backend/src/services/recoveryNetwork/hooks.ts` | added | 27 | 0 | 67ce281 |
| `backend/src/services/recoveryNetwork/institutionalSources.ts` | added | 56 | 0 | 2c11c54 |
| `backend/src/services/recoveryNetwork/keyProvider.ts` | added | 82 | 0 | 94e3cb4 |
| `backend/src/services/recoveryNetwork/transactions.ts` | added | 43 | 0 | 67ce281 |
| `backend/src/services/recoveryNetwork/types.ts` | added | 133 | 0 | 94e3cb4 |
| `backend/src/services/recoveryNetwork/wiring.ts` | added | 147 | 0 | 67ce281 |
| `backend/src/services/recoveryProfile.service.ts` | added | 152 | 0 | 94e3cb4 |
| `backend/src/services/recoverySighting.service.ts` | added | 285 | 0 | 67ce281 |
| `backend/src/workers/recoveryNetwork.worker.ts` | added | 35 | 0 | 67ce281 |

## Migrations

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `backend/migrations/recovery-network/0001-canonical-recovery-profiles.ts` | added | 46 | 0 | 4af70d4 |
| `backend/migrations/recovery-network/0002-scanners-and-beacon-credentials.ts` | added | 83 | 0 | 4af70d4 |
| `backend/migrations/recovery-network/0003-durable-recovery-sightings.ts` | added | 37 | 0 | 4af70d4 |
| `backend/migrations/recovery-network/0004-identifier-protection-and-legacy-retirement.ts` | added | 133 | 0 | 4af70d4 |
| `backend/migrations/recovery-network/lib.ts` | added | 88 | 0 | 4af70d4 |
| `backend/migrations/recovery-network/run-all.ts` | added | 11 | 0 | 4af70d4 |

## Backend tests

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `backend/__tests__/recovery-network/harness.ts` | added | 169 | 0 | 4af70d4 |
| `backend/__tests__/recovery-network/legacy-retirement.test.ts` | added | 73 | 0 | 2c11c54 |
| `backend/__tests__/recovery-network/recovery-network.mongo.integration.test.ts` | added | 147 | 0 | 4af70d4 |
| `backend/__tests__/recovery-network/recovery-network.test.ts` | added | 491 | 0 | 2b35e2c |
| `backend/__tests__/recovery-network/units.test.ts` | added | 192 | 0 | 2c11c54 |

## Backend config

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `backend/package.json` | modified | 4 | 2 | 4af70d4 |
| `backend/render.yaml` | modified | 5 | 0 | 2c11c54 |
| `backend/tsconfig.migrations.json` | added | 5 | 0 | 4af70d4 |

## Retired legacy (archive)

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `backend/legacy/retired-recovery-network-20261201/README.md` | added | 14 | 0 | 2c11c54 |
| `backend/legacy/retired-recovery-network-20261201/__tests__/recovery.test.ts` | renamed from `backend/__tests__/recovery.test.ts` | 0 | 0 | 2c11c54 |
| `backend/legacy/retired-recovery-network-20261201/routes/community.ts` | renamed from `backend/routes/community.ts` | 0 | 0 | 2c11c54 |
| `backend/legacy/retired-recovery-network-20261201/routes/networkEffects.ts` | renamed from `backend/routes/networkEffects.ts` | 0 | 0 | 2c11c54 |
| `backend/legacy/retired-recovery-network-20261201/routes/recovery.ts` | renamed from `backend/routes/recovery.ts` | 0 | 0 | 2c11c54 |
| `backend/legacy/retired-recovery-network-20261201/services/networkEffects/crowdSourcedTracking.ts` | renamed from `backend/services/networkEffects/crowdSourcedTracking.ts` | 0 | 0 | 2c11c54 |
| `backend/legacy/retired-recovery-network-20261201/services/networkEffects/droneIntegration.ts` | renamed from `backend/services/networkEffects/droneIntegration.ts` | 0 | 0 | 2c11c54 |
| `backend/legacy/retired-recovery-network-20261201/services/networkEffects/insuranceIntegration.ts` | renamed from `backend/services/networkEffects/insuranceIntegration.ts` | 0 | 0 | 2c11c54 |
| `backend/legacy/retired-recovery-network-20261201/services/networkEffects/smartContractBounties.ts` | renamed from `backend/services/networkEffects/smartContractBounties.ts` | 0 | 0 | 2c11c54 |
| `backend/legacy/retired-recovery-network-20261201/services/networkEffects/socialNetworkAnalysis.ts` | renamed from `backend/services/networkEffects/socialNetworkAnalysis.ts` | 0 | 0 | 2c11c54 |

## Web app

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `app/community/page.tsx` | modified | 5 | 217 | 2c11c54 |
| `app/personal/detection/page.tsx` | deleted | 0 | 2 | 20f2319 |
| `app/personal/page.tsx` | modified | 1 | 1 | 20f2319 |
| `app/personal/recovery/__tests__/recoveryCentre.test.tsx` | added | 120 | 0 | 20f2319 |
| `app/personal/recovery/page.tsx` | added | 367 | 0 | 20f2319 |
| `app/recovery-network/__tests__/recoveryNetworkPage.test.tsx` | added | 28 | 0 | 2c11c54 |
| `app/recovery-network/page.tsx` | modified | 75 | 235 | 2c11c54 |

## Web components

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `components/Nav.tsx` | modified | 2 | 2 | 2c11c54 |
| `components/recovery/RecoveryMap.tsx` | added | 43 | 0 | 20f2319 |

## Browser E2E

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `e2e/recovery-network.spec.ts` | added | 120 | 0 | 2b35e2c |

## Mobile app

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `mobile/App.tsx` | modified | 2 | 0 | 6a62944 |
| `mobile/app.json` | modified | 11 | 5 | 6a62944 |
| `mobile/src/api/enrollment.ts` | modified | 3 | 0 | 6a62944 |
| `mobile/src/api/recoveryNetwork.ts` | added | 51 | 0 | 6a62944 |
| `mobile/src/screens/dashboard/DashboardScreen.tsx` | modified | 1 | 0 | 6a62944 |
| `mobile/src/screens/devices/DeviceDetailsScreen.tsx` | modified | 1 | 0 | 6a62944 |
| `mobile/src/screens/recovery/RecoveryNetworkScreen.tsx` | added | 177 | 0 | 6a62944 |
| `mobile/src/services/recoveryNetwork/beaconProtocol.ts` | added | 92 | 0 | 6a62944 |
| `mobile/src/services/recoveryNetwork/capabilities.ts` | added | 79 | 0 | 6a62944 |
| `mobile/src/services/recoveryNetwork/observationQueue.ts` | added | 119 | 0 | 6a62944 |
| `mobile/src/services/recoveryNetwork/runtime.ts` | added | 130 | 0 | 6a62944 |
| `mobile/src/services/recoveryNetwork/secureStorage.ts` | added | 87 | 0 | 6a62944 |
| `mobile/src/services/recoveryNetwork/service.ts` | added | 209 | 0 | 6a62944 |
| `mobile/src/services/recoveryNetwork/uploader.ts` | added | 86 | 0 | 6a62944 |

## Mobile native module

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `mobile/modules/simtrace-recovery-beacon/android/build.gradle` | added | 16 | 0 | 6a62944 |
| `mobile/modules/simtrace-recovery-beacon/android/src/main/AndroidManifest.xml` | added | 16 | 0 | 6a62944 |
| `mobile/modules/simtrace-recovery-beacon/android/src/main/java/expo/modules/simtracebeacon/BeaconScanReceiver.kt` | added | 81 | 0 | 6a62944 |
| `mobile/modules/simtrace-recovery-beacon/android/src/main/java/expo/modules/simtracebeacon/SimtraceRecoveryBeaconModule.kt` | added | 202 | 0 | 6a62944 |
| `mobile/modules/simtrace-recovery-beacon/expo-module.config.json` | added | 5 | 0 | 6a62944 |
| `mobile/modules/simtrace-recovery-beacon/index.ts` | added | 50 | 0 | 6a62944 |
| `mobile/modules/simtrace-recovery-beacon/ios/SimtraceRecoveryBeacon.podspec` | added | 14 | 0 | 6a62944 |
| `mobile/modules/simtrace-recovery-beacon/ios/SimtraceRecoveryBeaconModule.swift` | added | 207 | 0 | 6a62944 |
| `mobile/modules/simtrace-recovery-beacon/package.json` | added | 7 | 0 | 6a62944 |

## Mobile tests

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `mobile/src/__tests__/beaconProtocol.test.ts` | added | 48 | 0 | 6a62944 |
| `mobile/src/__tests__/recoveryNetwork.test.ts` | added | 234 | 0 | 6a62944 |

## Documentation

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `docs/recovery-network/ARCHITECTURE-AND-DATA-FLOW.md` | added | 73 | 0 | 197a138 |
| `docs/recovery-network/G0-foundation-baseline.md` | added | 82 | 0 | c780656 |
| `docs/recovery-network/HANDOVER.md` | added | 95 | 0 | 197a138 |
| `docs/recovery-network/INSTITUTIONAL-READINESS.md` | added | 38 | 0 | 2c11c54 |
| `docs/recovery-network/MIGRATIONS.md` | added | 62 | 0 | 4af70d4 |
| `docs/recovery-network/MOBILE-BLE-CAPABILITY-REPORT.md` | added | 77 | 0 | 6a62944 |
| `docs/recovery-network/RELEASE-GATES.md` | added | 47 | 0 | 197a138 |
| `docs/recovery-network/SECURITY-PRIVACY-ASSESSMENT.md` | added | 48 | 0 | 197a138 |
| `docs/recovery-network/beacon-test-vectors.json` | added | 43 | 0 | 94e3cb4 |

## Repository config / scripts

| File | Change | + | − | Last commit |
|------|--------|---|---|-------------|
| `lib/api.ts` | modified | 0 | 4 | 2c11c54 |
| `render.yaml` | modified | 5 | 0 | 2c11c54 |
| `scripts/e2e/insurance-portal-static-audit.mjs` | modified | 3 | 1 | 2c11c54 |
| `src/App.tsx` | modified | 4 | 0 | 20f2319 |
