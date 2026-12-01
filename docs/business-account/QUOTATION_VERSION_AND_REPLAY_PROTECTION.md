# Quotation version and replay protection

**Status: NOT IMPLEMENTED for customer-originated decisions.**

Existing RepairJob quotation subdocuments have versions, but they do not yet provide the complete immutable, customer-authenticated approval challenge described in the phase prompt. The staff decision endpoint is limited to in-person attestation and does not claim portal authentication.

Required: immutable version snapshots, one-time hashed challenge, expiry, version digest, authenticated customer and customer-record binding, unique idempotency key, transactional single-decision update, invalidation on supersession, and rejection of expired/replayed/version-mismatched decisions.
