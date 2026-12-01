# SIMTRACE Payment Provider Capability Matrix — 28 November 2026

## Provider capability and evidence status

| Provider | Implemented source capability | What is not certified | Release boundary |
|---|---|---|---|
| Safaricom M-Pesa Daraja | OAuth client-credentials token, STK Push, STK Query, reversal request, HTTPS callbacks with shared callback token, independent STK Query before payment state changes, reversal callback correlation | No Daraja sandbox credentials or transactions executed; no merchant/shortcode/initiator onboarding evidence; no production callback allowlisting; no settlement statement fixture; Daraja callback is not a cryptographic signature in this implementation | Callback token + independent provider query are used; success now additionally requires amount, KES currency and receipt evidence. A status query alone cannot settle because it does not provide the settlement amount/receipt facts needed by this code. Live gate remains off |
| Stripe cards | Hosted Checkout, test/live secret-key environment distinction, raw-body HMAC webhook verification with timestamp tolerance, checkout retrieval, idempotent refund API request, refund event correlation | No Stripe test key, webhook secret, test-mode transaction, signed event replay, refund test, dispute test, or settlement report executed | Webhook success must match the payment attempt amount, currency and provider transaction reference. Browser redirect is not payment proof. Live gate remains off |
| Bank transfer / bank API | Explicit provider selection and reconciliation row schema; bank initiation/status/refund is not exposed as an operational capability | No bank selected, no bank API contract, no onboarding, no credentials, no sandbox, no statement fixture | Checkout rejects bank initiation with `BANK_PROVIDER_NOT_CONFIGURED`; no funds-transfer instructions are displayed |
| Manual settlement evidence | Tenant-scoped settlement row import, integer minor-unit matching, duplicate detection, mismatch exceptions, immutable source evidence | No automated bank/M-Pesa/Stripe statement fetch, no provider fee evidence, no real statement fixture | Import never changes payment attempt state or marks an invoice paid |

## Payment integrity hardening implemented in this checkpoint

- Provider success events must include the exact amount in minor units, currency and a non-empty provider transaction reference.
- Amount and currency mismatches are rejected before the invoice/payment state transition.
- Stripe Checkout status retrieval now carries amount and currency into the settlement validation path.
- M-Pesa callback checkout reference is checked against the authenticated Daraja query response. Callback amount is converted from whole KES to minor units and receipt evidence is required for a successful state transition.
- M-Pesa STK Query alone cannot settle an invoice when amount/receipt evidence is unavailable.
- Added `commercial-payment-facts.test.ts` for exact match, amount mismatch, currency mismatch, missing evidence and non-success event behavior.
- Request URL sanitization now redacts `callback_token`, authorization/token/secret/signature/API-key/password query values in application request, error and not-found logs/responses; raw request URL is also redacted in Pino serialized request records.
- Reverse proxies, WAFs, CDN and load-balancer access logs must separately redact the callback query token; this cannot be verified from the application source.
- Live payments remain disabled in `env.production.template` and must remain disabled in deployment until the independent release process approves activation.

## Provider references reviewed

- Safaricom Daraja 3.0 API catalogue: https://developer.safaricom.co.ke/apis
- Safaricom Transaction Status: https://developer.safaricom.co.ke/apis/TransactionStatus
- Safaricom M-PESA Express Query: https://developer.safaricom.co.ke/apis/mpesa-express-query
- Stripe Checkout server-side fulfillment guidance: https://docs.stripe.com/payments/existing-customers?platform=web&ui=stripe-hosted
- Stripe event reference (includes refund and dispute event families): https://docs.stripe.com/api/events

## Required provider onboarding evidence

For Daraja: merchant account and product entitlement; sandbox app credentials; shortcode; passkey; approved transaction type; reversal initiator and encrypted security credential where applicable; registered HTTPS callback URLs; successful sandbox evidence for success/failure/cancel/timeout/duplicate/replay/refund/reversal; production approval and settlement statement format.

For Stripe: account/merchant activation; test secret and publishable keys; webhook signing secret; configured webhook events; test cards; successful/failed/asynchronous payment evidence; refund and dispute test evidence; payout/settlement report sample; production account approval.

For a bank: choose the bank and product first, then obtain its official API contract, onboarding, authentication model, callback or statement format, sandbox credentials and refund/reversal capabilities. Do not implement a guessed bank interface.
