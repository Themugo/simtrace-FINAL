# SIMTRACE Authentication and OTP Verification Hardening — 28 November 2026

## Defects found and corrected

- The web login SMS-OTP mode displayed a hardcoded demo code and authenticated with a fixed demo password instead of verifying an SMS code.
- The registration UI displayed demo OTP values and did not actually verify the code before treating registration as complete.
- The backend OTP service generated a code and could echo it to logs in development when no delivery provider was configured.
- The legacy phone-verification route used a second Redis path that could create a passwordless user and did not align with the account's canonical `phone` field.
- Password login did not require the email/phone used to sign in to be verified.
- Privileged dashboard security OTPs and password-reset codes could be written to development logs; their HMAC helper had a hardcoded fallback secret.
- The privileged password-reset sender passed a Mongoose document instead of the official email address to the email provider.
- Lost privileged OTP reporting previously logged a warning while leaving the notification unimplemented; it now returns an explicit `notificationState: not_configured` instead of implying a security alert was sent.

## Changes

- Registration now creates a pending account and does not issue a session token.
- `/api/auth/verify/send` and `/api/auth/verify/check` are mounted through the canonical auth router and protected by the auth rate limiter.
- OTP generation uses `crypto.randomInt`; codes are stored as bcrypt hashes, expire, have a maximum attempt count and a per-destination resend interval.
- Email/SMS/voice provider absence returns an explicit service-unavailable response. Delivery failure removes the pending OTP and returns an error; no development code is echoed.
- SMS provider acceptance is checked against recipient status. UI text distinguishes provider submission from handset delivery.
- Verification requires an existing, active account. It marks the chosen contact verified and only then issues a session.
- Password login requires the email or phone used to sign in to be verified.
- Login and registration UIs now use real OTP request/check APIs and no longer contain demo codes/passwords.
- The unsafe duplicate phone-verification route delegates to the canonical route; the legacy passwordless-user creation path was removed.
- Privileged security OTP and password-reset secrets require a dedicated `SECRET_HASH_KEY` of at least 32 bytes. Provider delivery must be configured; code logging was removed; failed password-reset delivery is recorded as `delivery_failed`.
- The enterprise governance page no longer shows fabricated passkeys, SOC/ISO certifications, SS7/CEIR activity, cloud spend, trace IDs or feature-flag state. It is admin-protected and labels disconnected systems accurately.
- The main onboarding wizard now requires an authenticated account, submits device registration through the canonical API, leaves ownership verification pending, and does not claim family invitations, recovery PINs, carrier blacklist actions or permissions were activated.

## Required runtime setup

Configure in a secret manager, not source control:

- `SECRET_HASH_KEY`: dedicated random secret, at least 32 bytes.
- `AT_API_KEY` and `AT_USERNAME` for Africa's Talking SMS (use the provider's explicit sandbox username in sandbox).
- Or Twilio account SID, auth token and from-number for the supported Twilio SMS/voice path.
- `SENDGRID_API_KEY` for email verification.

Then execute successful/failed/expired/duplicate/wrong-code/too-many-attempts/resend-rate-limit tests with real provider sandbox accounts and test mailboxes/phone numbers. Verify application, reverse-proxy and provider logs never include OTPs or callback secrets. Provider acceptance must not be reported as handset delivery.

**Status:** source-level and static contract checks pass. No SMS/email/voice sandbox delivery was executed because provider credentials and test destinations were not available.
