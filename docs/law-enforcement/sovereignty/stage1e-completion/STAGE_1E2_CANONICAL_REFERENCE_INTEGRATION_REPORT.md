# Canonical Reference Integration

Status: PARTIAL IMPLEMENTATION

Changes:
- Added optional opaque `sourceIncidentReference` and `canonicalDeviceReference` fields to the authority investigation schema.
- Added source system, source version and verification timestamp metadata.
- Retained legacy ObjectId fields only as deprecated, optional, non-populated historical compatibility fields, excluded from default query selection.
- Added a partial unique authority/sourceIncidentReference index.
- Added an injected `resolveCaseSources` service operation. It verifies case scope and uses only the supplied canonical resolver for incident/device attributes; it fails closed on revoked, stale, unavailable or mismatched-version outcomes.

Not completed:
- The legacy investigation service still directly queries `Device` and `LostDeviceReport`.
- Existing case creation and transitions have not yet been fully converted to opaque references.
- No production or historical migration was performed.
- No real provider canonical resolver adapter was available or exercised.

No-match remains distinct from clearance. Owner personal information is not requested by the new resolver service.
