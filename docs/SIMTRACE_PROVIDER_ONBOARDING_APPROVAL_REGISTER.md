# SIMTRACE Provider Onboarding and Approval Register — 28 November 2026

| Provider | Product | Onboarding | Sandbox credentials | Runtime tests | Production approval |
|---|---|---|---|---|---|
| Safaricom | Daraja 3.0 / M-Pesa STK Push, Query and Reversal (as entitled) | Not verified | Not supplied | Not run | Not approved |
| Stripe | Hosted Checkout, webhooks and refunds | Not verified | Not supplied | Not run | Not approved |
| Kenyan bank | Not selected | Not started | Not supplied | Not run | Not approved |

## Evidence required

### Safaricom

- Merchant/account owner and shortcode confirmation.
- Daraja app, consumer key/secret and passkey.
- Approved STK, query and reversal product entitlements.
- Current callback payload/authentication requirements and approved HTTPS URLs.
- Sandbox transaction and reversal logs.
- Settlement statement and fees.
- Production onboarding/go-live approval.

Official portal: https://developer.safaricom.co.ke/apis

### Stripe

- Test secret and webhook signing secret.
- Public HTTPS staging endpoint and selected event subscriptions.
- Signed success/failure/async/refund webhook tests.
- Refund and dispute workflow evidence.
- Settlement statement and fee evidence.
- Production account and release approval.

### Bank

- Business-selected bank and exact API product.
- Official integration specification, merchant onboarding, sandbox credentials, signed callback requirements, statement format, refund/reversal and production entitlement.

No provider credentials, onboarding status or approval has been invented.
