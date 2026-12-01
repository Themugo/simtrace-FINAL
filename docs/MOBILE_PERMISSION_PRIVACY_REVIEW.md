# SIMTRACE Mobile Permission Privacy Review

## Changes in this certification checkpoint

- Removed Android `READ_SMS`, `RECEIVE_SMS`, `READ_PHONE_STATE`, and `READ_PHONE_NUMBERS` from the app manifest.
- Removed the iOS Contacts usage description because the application does not demonstrate a contacts feature that requires it.
- Removed the onboarding screen's legacy `expo-permissions` requests for phone-state and SMS access.
- Reworded onboarding to explain explicit phone verification and device registration without implying that SIMTRACE silently reads SMS, SIM identifiers, a phone number, or IMEI.
- Retained location and camera permissions only for their declared feature purposes; location must still be requested at feature use and constrained by consent, scope, and expiry.

## Why

Broad SMS and telephony permissions are not required for ordinary OTP verification and create avoidable privacy, platform-policy, and store-review exposure. Modern mobile platforms also restrict access to persistent hardware identifiers such as IMEI. SIMTRACE should use explicit OTP verification and supported app-scoped device identifiers rather than promising unrestricted access to protected identifiers.

## Verification boundary

The manifest and source were inspected and updated. Native Android/iOS builds, generated-manifest inspection, runtime permission prompts, and store-policy review remain unverified because this environment has no Android SDK/emulator, Xcode/iOS simulator, or physical devices.


## Additional background-service safety corrections

- The old IMEI-only background location worker posted to `/track` without a consent-session contract. It is retired; the compatibility wrapper now requires an explicit server-issued consent session, expiry and background scope and delegates to the canonical location service.
- The SIM-change worker emitted placeholder ICCID/IMSI/MSISDN values. It now fails closed until a verified native provider exists.
- The background evidence worker contained a placeholder covert-camera capture path. Background camera capture is disabled; evidence must be user-initiated and use the private quarantine/scanning pipeline.
- The legacy panic worker posted raw coordinates to an unmounted legacy API. It is disabled rather than reporting a false emergency success.
- `BackgroundServicesManager` no longer starts background location by default; it requires explicit opt-in plus a consent-bound session.

These are source-level safety corrections. Native runtime permission and device tests remain pending.
