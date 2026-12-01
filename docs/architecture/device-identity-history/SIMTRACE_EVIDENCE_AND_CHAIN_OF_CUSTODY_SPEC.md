# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Existing architecture
`DeviceEvidence` stores deviceId, submitter, evidenceType, private provider/object key, original name, MIME, size, SHA-256, status, malware scan state, source method/time, custody sequence/head hash, legal hold and retention fields. `EvidenceCustodyEvent` stores ordered action events with actor, role, occurredAt, serverReceivedAt, authorization basis, request/source, file digest and previous/current event hashes.
Device routes provide upload-intent creation, completion, rescan, listing, custody, integrity verification, manifest export, legal hold and authorized download. Institutional evidence has a separate institutional evidence model/workflow; do not merge unrelated institutional evidence into device evidence without a documented link.

## Evidence categories
Existing enum: purchase_receipt, manufacturer, carrier, organization_assignment, identity_document, other.
Proposed subcategories (metadata taxonomy, not necessarily new storage): purchase proof; ownership documents; device/identifier photos; repair intake photos; diagnostics; repair receipts; customer statements; incident evidence; identity-conflict evidence; reviewer evidence; recovery evidence.

## Chain-of-custody sequence
```mermaid
sequenceDiagram
 participant A as Authorized actor
 participant API as Evidence API
 participant S as Private storage
 participant AV as Malware/integrity checks
 participant C as Custody ledger
 A->>API: Request upload intent
 API->>C: UPLOAD_INTENT_CREATED
 API-->>A: Scoped upload target
 A->>S: Upload file
 A->>API: Complete upload
 API->>AV: Validate digest/type/scan
 AV-->>API: Scan outcome
 API->>C: SUBMITTED + integrity/scan event
 API-->>A: Evidence status
```

## Required evidence provenance
Each record/event must retain submitting actor, source method, client capture time where available, server receipt time, source record, device/case/job association, digest, malware/integrity status, custody chain and access history. A digest proves byte-level consistency relative to a reference digest; it does not prove truth, authorship, legal admissibility or camera-clock accuracy.

## Important design gap
`DeviceEvidence.deviceId` is required. Repair jobs may exist before an authoritative Device match. Do not create a placeholder Device just to attach evidence. Introduce a controlled pending association (e.g. evidence-to-repair-job link under the same secure evidence policy) or defer device evidence attachment until a canonical match exists. Preserve original upload and custody record when later linking.

## Storage and retention
The earlier checkpoint reports local filesystem storage for some business report PDFs; that is not evidence that DeviceEvidence uses the same storage. Verify each provider adapter and deployment storage configuration. Retention must honor legal holds, documented retention schedule, export audit and disposal events. No ordinary repairer may enumerate/download evidence outside their organization/job authorization.
