# SIMTRACE Mobile Security Report

**Status:** CONFIGURATION SOURCE REVIEW; NATIVE/DEVICE CERTIFICATION PENDING

## Remediation

- Production Expo config now requires explicit `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SOCKET_URL`.
- Production config rejects missing values, localhost/loopback and non-HTTPS endpoints.
- Development localhost defaults remain available for local work.
- Security configuration behavior was executed directly: 3/3 checks passed.
- Existing mobile permission audits passed: no broad SMS/telephony permission request; location/background controls require explicit user consent and scope.

## Not tested

No Expo production build, Android APK/AAB, iOS IPA, simulator, physical device, binary signing, secure storage inspection, local database inspection, screenshot/app-switcher exposure, deep-link abuse, rooted/jailbroken behavior, APNs/FCM delivery or push receipt was tested. Android SDK/ADB and Xcode/macOS were unavailable.

## Required closure

- Build Android and iOS with production staging URLs.
- Inspect binaries and embedded configuration for localhost, secrets and debug flags.
- Verify SecureStore token handling, logout/account switch, session revocation and sensitive cache clearing.
- Test push payloads for sensitive location/evidence disclosure.
- Test permission denied/revoked/limited states and background location lifecycle.
- Test deep links, notification tap routing, offline recovery and device OS restrictions.
- Capture device model, OS version, build hash and evidence for every test.
