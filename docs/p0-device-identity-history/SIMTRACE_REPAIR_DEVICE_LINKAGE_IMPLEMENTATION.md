# Repair Device Linkage Implementation

Status: source implementation added; backfill/runtime verification pending.

`RepairJob` now has nullable `canonicalDeviceId`, `identityResolution` (`resolved|unresolved|conflict`), `identifierObservationIds` and `evidenceIds`. Intake resolves only strong existing IMEI/serial/previous-observation links. Multiple identifiers pointing to different Devices remain a conflict. A repair job is still allowed when identity is unresolved; no new Device is created by intake. Existing inspection attachment can safely set the canonical Device link. The migration backfills only same-organization, same-branch inspection links.

New repair intake records typed identifier observations and keeps raw serial/IMEI out of ordinary response objects. Legacy jobs remain readable because the new fields are nullable/defaulted.
