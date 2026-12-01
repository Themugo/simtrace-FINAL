# Evidence Linkage and Tenant Isolation Implementation

Status: source controls added; adversarial integration verification pending.

RepairJob can reference existing DeviceEvidence records. Linking requires a resolved canonical Device, an available evidence record with the same Device ID, submission by the authenticated staff member and acceptable scan status. Evidence bytes, storage keys, custody and malware scanning remain in the existing DeviceEvidence subsystem. Repairer organization and branch filters are enforced server-side; empty branch assignment now returns no branch-scoped records rather than widening access. Receipt and observation operations verify organization membership and branch scope. This does not replace a complete route-by-route security review of all legacy endpoints.
