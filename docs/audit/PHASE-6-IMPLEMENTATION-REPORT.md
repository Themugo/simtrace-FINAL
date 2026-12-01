# SIMTRACE Phase 6 — Evidence Capture and Chain of Custody

**Implementation status: PARTIALLY IMPLEMENTED IN SOURCE — NOT RUNTIME-VERIFIED / NOT PRODUCTION-CERTIFIED**  
**Baseline:** `SIMTRACE-PHASE5-FULL-UPDATED-PROJECT-20261127.zip`  
**Scope:** Evidence provenance metadata, persistent custody-event chain, independent chain verification, signed manifest support, access audit, legal holds, retention controls and removal of fabricated evidence demonstrations.

## Implemented in source

- Added MongoDB `EvidenceCustodyEvent` model with unique `(evidenceId, sequence)` and event-hash indexes.
- Extended `DeviceEvidence` with custody sequence/head hash, source method, source-reported capture time, server receipt time, legal-hold flag and retention deadline.
- Added `appendEvidenceCustodyEvent`, which uses a MongoDB transaction, optimistic head/sequence matching and majority write concern to append a SHA-256-linked event.
- Added a pure canonical-hashing module and full chain verification, including sequence gaps, previous-hash mismatches, event-hash mismatches and stored-head mismatches.
- Added authenticated device evidence custody-history and custody-verification endpoints.
- Added evidence-upload `Idempotency-Key` replay protection and request-equivalence checks. Completion is one-shot so duplicate completion requests cannot create repeated scan/custody transitions.
- Added custody events for upload-intent creation, integrity success/failure, scan start, scan clean/infected/unavailable, download authorization, manifest export and legal-hold changes.
- Changed the download event name to `DOWNLOAD_AUTHORIZED`; generating a short-lived URL does not prove that a recipient actually downloaded the bytes.
- Added a reviewer-only legal-hold endpoint with required reason and custody/audit records.
- Added evidence manifest export with canonical JSON, SHA-256 digest and Ed25519 digital signature. The public SPKI key is returned for independent signature verification. Export rechecks the stored object hash and custody chain before issuing the manifest; export contains metadata and custody events, not original file bytes.
- Added a standalone Node.js manifest verification utility and independent verification guide.
- Added `migrate-phase6-evidence-custody.ts` for collection/index creation and legacy evidence defaults.
- Added dry-run-first `retain-phase6-evidence.ts`; it excludes legal holds and devices with active disputes, and requires `--execute` for disposal. It uses the configured private storage adapter and records evaluation/disposal events.
- Added Ed25519 manifest signing tests, including tamper rejection and missing-key fail-closed behavior.
- Replaced the evidence UI's fabricated evidence, synthetic hashes, fake download links and fake court affidavit with backend-backed evidence metadata, custody history and verification results.
- Replaced the legacy evidence detail page's hardcoded sample case, IMEI, investigator, hash and simulated verification with an honest route to the authenticated workspace.
- Removed seeded in-memory evidence records from the legacy service. Legacy upload and in-memory custody operations now fail closed instead of fabricating storage or durable custody.
- Updated report wording to state that generated investigation text is a draft and not digitally signed or independently verified.

## API additions

Mounted under the existing authenticated `/api/devices` router:

- `GET /:id/evidence/:evidenceId/custody`
- `POST /:id/evidence/:evidenceId/verify-custody`
- `POST /:id/evidence/:evidenceId/export-manifest`
- `PATCH /:id/evidence/:evidenceId/legal-hold`

Existing upload-intent, completion, evidence-list and download authorization endpoints now write custody events and expose the server-recorded SHA-256 only to authorized evidence viewers.

## Integrity model

Each event hash covers canonicalized event data, including evidence/device IDs, sequence, action, actor, role, timestamps, authorization basis, source, file hash, previous event hash and metadata. The evidence document stores the current chain sequence and head hash. Appending requires a MongoDB transaction and an optimistic compare-and-set update. Verification recomputes each event hash from persisted event content and compares the final chain head to the evidence record.

This is tamper-evident application data, not an absolute guarantee of immutability. Database administrators or a compromised database can potentially rewrite both events and the head. Production requires restricted database roles, backup protection and independent signed checkpoint retention.

## Provider and operational limitations

- Private evidence storage adapter remains intentionally unconfigured and fails closed.
- Malware scanning adapter remains intentionally unconfigured and fails closed. Evidence cannot become `available` through the normal upload flow until a real scanner reports clean.
- No cloud storage credentials, malware scanner credentials, external timestamp authority or production signing key were available.
- Manifest signing requires `EVIDENCE_MANIFEST_PRIVATE_KEY` containing a PEM-encoded Ed25519 private key. Do not commit it. Public key returned in the manifest response supports independent verification; key rotation and trusted distribution still need an operational policy.
- The export endpoint creates a signed metadata/custody manifest, not a ZIP containing evidence bytes. Actual file-package export remains dependent on a configured storage provider and a separate approved export workflow.
- Source-reported capture time and source method are assertions from the submitting client; they are not proof that the client captured the content at that time.
- No court-admissibility claim is made.
- Full recipient invitation/acceptance and delegated evidence-sharing workflows are not implemented in this phase.
- A dedicated reviewer evidence queue/detail UI is not implemented; reviewer controls are exposed through the authenticated backend endpoints and existing admin/recovery surfaces.
- A generalized evidence derivative/redaction/transcoding pipeline is not implemented; original files are not transformed by the new flow.
- Evidence is integrated with existing device ownership and dispute scope; a complete recovery-case evidence package export and case-level evidence classification workflow still require further implementation.
- Custody append requires MongoDB transaction support (replica set or sharded cluster). A standalone MongoDB deployment will fail closed.
- Legacy evidence documents require the migration before their custody sequence/head can be relied upon.

## Production decision

**NOT PRODUCTION-READY.** Complete dependency installation, project-wide type checks/builds, backend and browser tests, MongoDB replica-set migration/concurrency tests, private storage onboarding, malware scanner onboarding, real upload/download hash verification, key provisioning/rotation, independent checkpoint retention and security review before enabling production evidence intake.
