# Android and iOS Certification Report — 28 November 2026

## Source inspection

The Expo/React Native app uses `mobile/App.tsx` navigation, SecureStore-backed authentication, canonical API wrappers, family/device/location/evidence/institutional/intelligence/billing/notification screens and Expo notification/location configuration. The mobile permission and background-safety static audits pass.

## Build/device status

No Android or iOS native build was produced:
- Expo CLI and project dependencies are unavailable.
- Android SDK/ADB and emulator are unavailable.
- Xcode/iOS simulator and Apple signing/provisioning credentials are unavailable.
- No physical Android or iOS test device was connected.
- No APNs/FCM/Expo production credentials or staging push registration were supplied.

No install, first launch, permission prompt, push-token registration, push receipt, handset delivery, notification tap, deep link, session refresh, background/foreground or offline recovery test was run.

## Required next execution

1. Install the mobile lockfile under a supported Node version.
2. Validate Expo SDK compatibility and produce an Android development build.
3. Configure EAS/build profiles and Android package/signing credentials.
4. Configure Apple bundle identifier, push entitlement, provisioning profile and signing credentials; build IPA on macOS/Xcode.
5. Test Android and iOS on real devices.
6. Test notification lifecycle separately as queued, submitted, provider accepted/rejected, receipt status, device delivered (only if independently observable), opened and acknowledged.
7. Verify notification previews do not expose location, evidence or other sensitive data.
8. Capture build logs, device/OS versions, screenshots and test records.

**Certification status:** source/configuration reviewed; native build and device certification pending.
