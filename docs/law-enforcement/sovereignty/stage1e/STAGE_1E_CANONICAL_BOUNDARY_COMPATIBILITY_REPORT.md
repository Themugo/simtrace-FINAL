# Canonical boundary compatibility

**Status: BLOCKED / PRESERVED FAIL-CLOSED.**

The investigation schema still declares `sourceIncidentId` as an ObjectId reference to `LostDeviceReport` and `canonicalDeviceId` as an ObjectId reference to `Device`. The Stage 1D opaque-reference utility exists, but it is not wired into the live investigation service. The legacy service still queries provider Device, LostDeviceReport, DeviceDispute and DeviceEvidence models directly.

No duplicate canonical registries were created. No new cross-database population was introduced. The authority operational runtime remains disabled. Stage 1E does not claim the canonical boundary acceptance gate.

