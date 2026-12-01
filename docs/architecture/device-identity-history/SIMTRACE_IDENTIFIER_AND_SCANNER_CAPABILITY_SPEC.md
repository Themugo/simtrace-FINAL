# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Existing identifier behavior
`deviceIdentifier.service.ts` removes spaces/hyphens, validates numeric values 15–17 digits, applies a Luhn check only for 15 digits, hashes normalized values using HMAC-SHA256 with a dedicated `DEVICE_IDENTIFIER_HMAC_KEY` (non-production JWT fallback), and masks all but last four digits. `RepairJob` stores masked IMEI and SHA-256 serial hash. BusinessInspection currently uses IMEI HMAC.
`mobile/src/services/deviceScanner.ts` returns blank IMEI/IMEI2/serial/deviceDna fields; it does not read protected identifiers. The repairer UI currently supports typed identifier entry. No complete camera barcode/QR/OCR workflow was verified in active repairer path.

## Target identifier observation contract
```json
{
  "identifierType": "IMEI1 | IMEI2 | SERIAL | EID | MEID | OTHER",
  "normalizedReference": "HMAC only; never raw identifier in ordinary logs",
  "maskedValue": "••••••••••1234",
  "captureMethod": "manual_entry | camera_barcode | camera_qr | ocr_candidate | customer_supplied | authorized_oem_diagnostic | authorized_provider_response",
  "operatorId": "actor reference",
  "organizationId": "tenant reference when applicable",
  "branchId": "branch reference when applicable",
  "capturedAt": "source capture time",
  "receivedAt": "server receipt time",
  "validation": {"formatValid": true, "checkDigitValid": true},
  "sourceEvidenceId": "optional evidence reference",
  "operatorConfirmed": true
}
```

## Scanner architecture
1. Manual entry remains universal fallback.
2. Camera barcode/QR scans supported symbologies and parses candidate values; user confirms before server submission.
3. OCR returns candidate + confidence + image evidence reference; never silently accepts uncertain text.
4. Authorized OEM/carrier adapters are separate, contract-backed integrations.
5. Browser/mobile scanner never claims protected modem/IMEI access.
6. Camera denied/unsupported/poor-light/OCR failure routes to manual entry without losing intake.
7. Offline captures are queued only if encrypted and explicitly disclosed; server timestamp on sync is separate from capture timestamp.

## Hash migration
Do not convert existing SHA-256 serial hashes by hashing the hash and calling it HMAC. A keyed HMAC cannot be computed from the original value if it is no longer available. Recommended staged migration:
- Keep legacy hash tagged `sha256_legacy_v1`.
- For newly observed serials, store HMAC with key version (`hmac_sha256_v2`).
- If user re-presents serial, compute new HMAC and link after verified match; never overwrite old reference.
- Key rotation uses dual-read/dual-write or versioned lookup with controlled backfill where plaintext is legitimately available.
- Audit all access to raw identifiers; never log them.
