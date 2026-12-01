# SIMTRACE Device Verification Policy — Phase 2

## Permitted states

New registration is pending and does not establish ownership. Supported verification request methods are purchase receipt, manufacturer, carrier, organization assignment and other reviewed evidence. Requests remain `pending_manual_review`.

The API accepts only an opaque evidence reference, not a public URL. This does not itself validate the evidence. A reviewer must independently retrieve and inspect the evidence through an approved storage process before submitting a decision with `evidenceReviewed: true` and a review note.

## External verification

No manufacturer/carrier provider credentials or verified provider adapters were present in the inspected source. The system must not report provider verification as successful. Those methods are manual-review requests until a real adapter is implemented and certified.

## Disputes and transfers

An ownership claim does not automatically change the device owner. Claims require privileged manual adjudication. A verified owner transfer requires owner initiation and recipient acceptance; the transfer is atomic against the expected previous owner.

## Privacy

IMEI/serial values are masked in new device API responses. Never use a device identifier alone as proof of ownership. Evidence must be stored through an access-controlled provider; do not place receipts, identity documents or raw identifiers in public URLs or logs.
