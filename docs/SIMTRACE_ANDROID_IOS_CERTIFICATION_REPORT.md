# SIMTRACE Android and iOS Certification Report — 28 November 2026

## Source/configuration review

The mobile project uses Expo SDK 50 / React Native 0.73 and contains account, device, family, location, evidence, institutional, AI, billing and notification screens/services. Permission and background-safety source audits passed as part of the 262 static checks.

## Runtime blockers

- No project dependencies installed; Expo CLI and ESLint unavailable.
- Android SDK, ADB and emulator unavailable.
- Xcode and macOS signing/provisioning unavailable.
- No physical Android/iOS devices.
- No push-provider credentials or real device delivery receipts.

No Android APK/AAB or iOS archive was built. No simulator, physical-device, background-location, push receipt, notification-tap, deep-link, offline recovery or secure-storage test was executed.

## Required next steps

1. Install dependencies from `mobile/package-lock.json` in the declared compatible environment.
2. Build Android on a configured Android SDK environment.
3. Build/sign iOS on macOS with approved provisioning.
4. Test supported OS versions and physical devices.
5. Exercise denied/limited/revoked location permission, foreground/background transitions, secure token persistence, upload interruption, push token invalidation, receipt delivery and notification routing.
6. Capture build logs, device/OS details, screenshots and test evidence.

No native mobile certification is claimed.
