# Payment Provider Certification Report — 28 November 2026

## Provider capability matrix

| Capability | Current source implementation | Certification status |
|---|---|---|
| Safaricom Daraja OAuth token | Client-credentials token request with cached expiry | Source inspected; sandbox call not run |
| M-Pesa STK Push | KES-only, whole-KES amount validation, phone validation, checkout reference persistence | Source present; no merchant sandbox credentials |
| M-Pesa callback | Shared callback token, checkout correlation, independent Daraja Express Query, amount/receipt facts from callback metadata | Not cryptographically signed by Daraja in this integration; exact portal contract and threat review required |
| M-Pesa status query | Calls Daraja Express Query and matches CheckoutRequestID | Source present; not executed |
| M-Pesa reversal | Daraja reversal request; stays processing until result callback and amount/receipt correlation | Source present; no reversal entitlement/credentials or callback fixture |
| Stripe hosted card checkout | Hosted Checkout Session, idempotency key, PaymentIntent metadata | Source present; no Stripe test secret |
| Stripe webhook | Raw-body HMAC signature, timestamp tolerance, supported event allowlist, durable inbox | Source present; no signed sandbox event run |
| Stripe refund | Provider refund API with idempotency key; webhook updates final outcome | Source present; no provider execution |
| Bank payments | Deliberately returns unavailable until bank selection/certification | Not implemented; bank not selected |
| Settlement reconciliation | Tenant/provider-scoped matching, amount/currency mismatch exceptions, immutable imported evidence | Source present; no provider statements imported |
| Chargebacks/disputes | No certified processor dispute lifecycle found in inspected route flow | Gap |

## Safety rules verified in source

- A browser redirect is not payment evidence.
- Payment success requires exact provider amount, currency and transaction reference.
- Stripe webhook signature verification uses the raw request bytes and timestamp tolerance.
- Duplicate provider event IDs are handled by a durable inbox.
- Refund request, approval, provider execution and completion are distinct states.
- M-Pesa reversal submission is not treated as completed refund.
- Bank payment initiation fails closed.
- Production provider use requires persisted provider approval and the global live-payment gate.

## External verification

Safaricom's current public Daraja 3.0 portal confirms the portal supports API discovery and sandbox simulation, but the complete API documentation and app-specific entitlements are accessed through the developer portal. No authenticated merchant account or sandbox credentials were available in this run. Confirm the current STK Push, Express Query, reversal, callback URL and production go-live requirements inside the merchant's actual Daraja account: https://developer.safaricom.co.ke/

Stripe's Checkout documentation directs integrations to use server-side webhook events for fulfillment rather than trusting the browser redirect: https://docs.stripe.com/payments/existing-customers?platform=web&ui=stripe-hosted

## Required next execution

1. Create/verify the Safaricom Daraja app and merchant shortcode in the official portal; supply sandbox consumer key/secret, passkey, shortcode, callback URLs, and permitted reversal/transaction-query capabilities.
2. Supply Stripe test secret and webhook signing secret; configure a public HTTPS staging webhook endpoint.
3. Execute success/failure/cancel/timeout/duplicate/invalid-signature/replay/delayed/refund/reversal/network-failure cases.
4. Obtain real settlement statement samples and reconcile them.
5. Select a bank and obtain its official API specification, sandbox credentials and merchant onboarding.
6. Obtain provider and finance sign-off before any live-payment release.

**Live payments remain disabled:** `COMMERCIAL_LIVE_PAYMENTS_ENABLED=false`.
