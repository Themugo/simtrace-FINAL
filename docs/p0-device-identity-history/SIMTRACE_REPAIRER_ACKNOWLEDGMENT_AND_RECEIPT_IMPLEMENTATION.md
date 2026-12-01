# Repairer Warning Acknowledgment and Receipt Implementation

Status: source implementation added; cryptographic/runtime tests pending.

A staff-specific `RepairerWarningPresentation` must exist before an acknowledgment can be recorded. Acknowledgments capture inspection, Device/job, organization/branch, staff, warning content/version, result, display/acknowledgment timestamps, decision, reason and idempotency key. Acknowledgments are append-only by API; corrections require a separate record rather than an update endpoint. Cross-staff replay is rejected.

Verification receipts are private organization-scoped records with masked identifier, type, capture method, inspection result/time, source coverage, incident reference when available, limitations, operator, acknowledgment and SHA-256 digest. Retrieval requires authenticated repairer access and records an audit event; retrieval recomputes the digest. Receipt text states that internal no-match is not universal registry clearance.

API: warning presentation, acknowledgment, receipt creation and receipt retrieval under `/api/repairer`.

Current retrieval returns an authenticated JSON receipt and integrity verification result. A separately rendered PDF/download artifact is not yet implemented; do not describe this as a downloadable PDF receipt.
