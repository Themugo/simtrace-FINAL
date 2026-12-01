# SIMTRACE Phase 9 — Provider Onboarding

## Email — Brevo

Set `BREVO_API_KEY` and `NOTIFICATION_EMAIL_FROM` in the backend runtime secret store. The sender must be verified in Brevo. Recipients must have `emailVerified=true` and email enabled in notification preferences. The adapter uses the Brevo transactional email API. A 2xx response is recorded as `accepted`, not delivered.

## SMS — Africa's Talking

Set `AT_USERNAME`, `AT_API_KEY`, and optionally `AT_SENDER_ID`. The account and sender ID must be approved for the destination. The user's verified phone must be E.164 (Kenyan example: `+2547...`). The adapter uses the Africa's Talking messaging API. A 2xx response is recorded as `accepted`, not handset-delivered.

## Credentials

Never commit credentials. Place provider variables in the backend runtime `.env` or production secret manager. The example file is a reference snippet and is not automatically loaded by dotenv. No real credentials are included in this archive.

## Not included

Provider delivery-receipt webhooks and callback signature/replay verification are not implemented in this phase. Do not infer actual delivery from an accepted response.
