# Canonical resolver integration

## Result: PARTIAL — contract exists; production workflows are not wired

The foundation contains `sovereignty/canonicalReference.ts`, opaque signed references and `authorityOperationalServices.ts`, including a resolver call for an existing case. However, the actual exported `investigation.service.ts` still imports provider Device/LostDeviceReport and legacy authority models and still uses default-connection sessions.

The actual incident-intake/case-creation flow therefore has not been converted to an authorized pre-case resolution contract. No claim is made that resolver calls protect the real production investigation path.

The Stage 1F gate must remain closed until case creation, association, review and updates all use the injected resolver and the relevant authorization context.
