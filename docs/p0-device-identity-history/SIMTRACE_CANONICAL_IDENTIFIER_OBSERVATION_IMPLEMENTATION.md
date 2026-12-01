# Canonical Identifier Observation Implementation

Status: source implementation added; runtime/database verification pending.

- Added `DeviceIdentifierObservation` as a provenance record, not a device registry.
- Typed identifiers: IMEI 1/2, serial number, EID, MEID and manufacturer ID.
- Capture methods distinguish manual, barcode, QR, OCR candidate, customer-supplied and authorized OEM/provider observations.
- Values are normalized, masked for display and stored as type-domain-separated HMAC-SHA256 hashes. Existing `hashDeviceIdentifier` behavior remains unchanged for legacy IMEI lookup.
- OCR candidates are rejected by the API unless `operatorConfirmed=true`.
- Existing canonical IMEI matching remains compatible. Previously observed secondary identifiers can resolve to the same Device.
- Different identifier observations resolving to different Device IDs produce `identityResolution=conflict`; no automatic merge occurs.
- Platform admin/super-admin review endpoint records reviewer, timestamp, decision and note. Linking is refused if another observation still points to a different Device.
- Historical serial SHA-256 hashes are not rewritten. New serial observations use HMAC; backfill only uses strong existing inspection relationships.

API: `POST /api/repairer/identifier-observations`; `POST /api/repairer/identifier-observations/:observationId/review`.
