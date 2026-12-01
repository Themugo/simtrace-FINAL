# Operational service convergence

## Result: BLOCKED / NOT CONVERGED

Inspected the actual exported operational service modules:

- `adoption.service.ts`: imports global `GovernmentAdoption` and `GovernanceEvent`.
- `hierarchy.service.ts`: imports global `GovernanceUnit` and `GovernmentAdoption`; calls the legacy adoption event helper.
- `officer-governance.service.ts`: imports global governance and officer models; starts two sessions with `mongoose.startSession()`.
- `investigation.service.ts`: imports provider Device, LostDeviceReport, DeviceDispute and DeviceEvidence models, global investigation/officer models, and starts four sessions with `mongoose.startSession()`.

These modules contain business operations and are not thin aliases to the injected factory. A safe full conversion requires method-by-method repository contracts and transaction propagation across every operation and caller. This execution did not replace those exports with an incomplete adapter or remove persistence without preserving their behavior.

No claim is made that the existing services have been converged. The authority application remains fail-closed and provider routes remain separated.
