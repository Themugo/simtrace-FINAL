# SIMTRACE Web, Mobile and Cross-Platform Certification — 28 November 2026

## Web source changes

- Added `e2e/responsive-certification.spec.ts` for public routes at 320, 360, 390 and 430 px, plus 768, 1366 and 1920 px. It checks document/body horizontal overflow.
- Existing Playwright configuration includes Chromium, Firefox and WebKit projects.
- Fixed a missing lazy page binding for the legacy `/telecom` compatibility route.
- Added the missing `platformWorkspace()` API method used by `UnifiedWorkspace`.
- Mounted `platform-integration.routes.ts` in the active modular API router. The workspace route requires authentication and organization context and reads the canonical workspace service.

## Mobile source changes

- Retained the existing React Navigation app entry and removed the unused Expo Router config plugin/typed-route setting, which conflicted with the active navigation architecture.
- Removed broad Android SMS/telephony permissions (`READ_SMS`, `RECEIVE_SMS`, `READ_PHONE_STATE`, `READ_PHONE_NUMBERS`) and the unused iOS Contacts usage declaration.
- Removed legacy onboarding permission requests for SMS and phone state. Phone verification is explicit OTP/manual entry.
- Reworked device metadata scanning to use only OS-exposed values from React Native platform constants and dimensions. The scanner no longer claims to read IMEI, SIM identifiers, serial number, MAC address, storage or a stable device fingerprint automatically.
- Background location is opt-in and requires a server-issued consent ID, an expiring session and explicit background scope. The old raw `/track` path is retired.
- SIM detection now fails closed because no verified native SIM/ICCID provider is installed; no fabricated ICCID/IMSI/MSISDN values are emitted.
- Background camera evidence capture is disabled. Evidence must be selected or captured in a visible user-initiated flow and pass the backend quarantine/scanning pipeline.
- The old panic-mode background worker is disabled because it posted to a legacy endpoint not mounted in the current modular backend. It no longer sends raw coordinates or reports success.

## Cross-platform integration findings

The active mobile navigation includes device registration, lost-device reporting, location consent, family safety, institutional access, AI intelligence, evidence, billing and notifications. Backend modular routes include device, recovery, location, family safety, institutional, AI-intelligence, commercial, notification and platform-workspace APIs.

The new platform-workspace route audit confirms the route/client mounting contract. Existing institutional, AI, commercial and notification static audits pass.

## Runtime tests not performed

- No dependency install completed; `npm ci` timed out and there is no project `node_modules` tree.
- No Playwright browser executable or running Vite/backend/database stack was available.
- No Android SDK, emulator, `adb`, Xcode, iOS simulator, Apple signing profile or physical devices were available.
- No Expo/EAS project ID or mobile signing credentials were provided.
- Push notification provider receipts and actual handset delivery/tap/acknowledgement were not exercised.

The responsive suite is authored, not executed. The mobile source and config were syntax/contract audited, not built or device certified.

## Required runtime certification

Install dependencies with the project-pinned Node 20.x runtime; start disposable databases and backend; execute Playwright in all three browser engines at all required viewports; build Android APK/AAB and iOS archive through the approved EAS/Xcode pipeline; install on real devices; test permission prompts, app lifecycle, secure storage, location consent/revocation, evidence quarantine, notification receipt/tap/acknowledgement and offline recovery.


## Unverified web prototype routes

A source audit found 24 legacy pages that displayed fabricated carrier/CEIR/SS7/Interpol/partner/compliance/marketplace/telemetry records or posted fabricated hardware metadata. They now redirect to the current ecosystem status, trust/compliance page or canonical workflow until a real provider/data source and authorization contract are implemented. See `docs/UNVERIFIED_ROUTE_RETIREMENT_20261128.md`.
