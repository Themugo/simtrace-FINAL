# Institutional Model Connection Map

Candidate institutional models identified:

- `evidenceCustodyEvent.model.ts` — currently uses default Mongoose model registration; not cut over.
- `deviceEvidence.model.ts` — currently uses default Mongoose model registration; not cut over.
- `lawEnforcementOfficer.model.ts` — currently uses default Mongoose model registration; not cut over.
- `lawEnforcementGovernance.model.ts` — currently uses default Mongoose model registration; not cut over.
- `institutional.model.ts` — currently uses default Mongoose model registration; not cut over.
- `policeInvestigationCase.model.ts` — currently uses default Mongoose model registration; not cut over.
- `notificationOutbox.model.ts` — currently uses default Mongoose model registration; not cut over.

`Device` and `LostDeviceReport` remain canonical public SIMTRACE sources. Police case currently stores cross-domain ObjectId references to both. This is not safe to assume across separate MongoDB deployments. No model rebinding or production data migration was performed.
