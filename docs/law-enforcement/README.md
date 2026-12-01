# Law Enforcement Module — Implementation Workstream

**Current state:** `AWAITING_GOVERNMENT_ADOPTION` (default; no operational police access).  
**Foundation audit:** `docs/audit/SIMTRACE_LAW_ENFORCEMENT_FOUNDATION_AUDIT.md`

The law-enforcement module must be built inside the active modular backend and must not mount the legacy police routes. It must reuse canonical Device, LostDeviceReport, P0 evidence/custody, location consent/access-audit and notification outbox infrastructure.

## Delivery sequence

1. Foundation audit — completed as static source/route audit.
2. Adoption gate and signed central authority bootstrap — implemented as a non-activating foundation; real trust-anchor provisioning remains external.
3. National hierarchy and station registry — initial scoped service/model and canonical station unit implemented; real government data provisioning remains gated.
4. Verified officer nominations, assignments and immutable accountability.
5. Device/incident lookup and investigation cases.
6. Investigation workflow, evidence and legal holds.
7. Missing-person legal policy and location authorization.
8. Inter-agency cooperation, alerts and recovery coordination.
9. Frontend command/station/officer/oversight workspaces.
10. Database, API, security, browser and scale certification.

No real station or officer may be provisioned before formal government adoption and approved activation evidence. Phase 2 has no public hierarchy mutation endpoints; the service layer is not yet connected to verified government officer assignments.
