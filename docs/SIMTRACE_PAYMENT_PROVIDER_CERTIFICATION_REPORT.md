# SIMTRACE Payment Provider Certification Report — 28 November 2026

## Results by provider

| Provider | Source status | Runtime status | Decision |
|---|---|---|---|
| Safaricom Daraja / M-Pesa | OAuth, STK Push, STK Query, reversal request and callbacks present | No credentials; no sandbox request | Not certified |
| Stripe cards | Hosted Checkout, raw-body signature verification, event inbox, refund adapter present | No test secret/webhook secret; no sandbox request | Not certified |
| Kenyan bank | Checkout deliberately rejects until a bank product is selected and approved | No bank selected or credentials | Unavailable by design |

## M-Pesa callback hardening delivered

The STK callback is treated as an untrusted hint and the backend independently calls Daraja STK Query before accepting a payment status. The callback itself is not a Daraja cryptographic signature; a configured shared callback token is used as an authenticity control and is checked using constant-time comparison. The provider's merchant-specific callback requirements still need confirmation in the actual Daraja account.

A source defect in reversal processing was fixed. Previously, an absent reversal `TransactionID` could satisfy the condition because missing values were treated as a match. The callback now requires all of the following before refund completion:

1. Daraja result code is success (`0`).
2. Callback amount is a valid whole-KES amount and exactly equals the approved refund amount.
3. Callback transaction ID is present.
4. Stored original payment receipt ID is present.
5. Callback transaction ID exactly matches the stored original receipt ID.

If a success callback lacks or mismatches these facts, the refund remains `processing`, receives `provider_status='unverified'` and a specific `failure_code`, and must be reconciled manually. It is not marked completed or failed. Provider failure result codes are marked failed.

Direct helper behavior: 9/9 cases passed. Static route audit: 7/7 passed. The Vitest regression file is included in `backend`'s `test:commercial` script but could not be run because Vitest dependencies were unavailable.

## Remaining payment gaps

- No Daraja consumer key/secret, passkey, shortcode or reversal initiator credentials were present.
- No Daraja STK Push, query, callback, reversal or timeout callback was executed.
- The shared callback-token design is not a cryptographic provider signature. Confirm provider-supported callback controls, ingress restrictions, URL secrecy/log redaction and merchant callback configuration with Safaricom/security review.
- No Stripe test secret or webhook signing secret was present; no signed event delivery or payment/refund was executed.
- No settlement statement, fee schedule or chargeback/dispute fixture was supplied.
- No bank was selected; the bank route continues to fail closed.
- No real customer charge, refund or reversal was attempted.

## Required next steps

1. Supply Daraja sandbox app credentials, shortcode, passkey and approved callback URLs.
2. Confirm exact Daraja product entitlements for STK Query and Transaction Reversal, callback payload schema and source/authentication controls.
3. Supply Stripe test secret and webhook signing secret; configure HTTPS staging webhook.
4. Execute success/failure/cancel/timeout/duplicate/invalid-token/replay/delayed/refund/reversal/network-failure cases.
5. Supply authentic settlement statements and reconcile provider transaction, fee, refund and reversal rows.
6. Select a bank product only if it is in scope; obtain official specification, sandbox and merchant approval.
7. Implement and certify dispute/chargeback lifecycle before claiming complete card operations.

**Live payment gate remains false.**
