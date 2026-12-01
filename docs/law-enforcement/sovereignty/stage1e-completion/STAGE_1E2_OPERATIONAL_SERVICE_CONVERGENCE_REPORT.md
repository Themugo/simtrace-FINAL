# Operational Service Convergence

Status: PARTIAL IMPLEMENTATION

Added `authorityOperationalServices.ts`, a dependency-injected authority service composition that uses `AuthorityRepositories` and an injected `CanonicalRecordResolver`.

Implemented in the new service layer:
- Adoption status lookup through the adoption repository.
- Active governance-unit lookup and scoped unit submission through repositories.
- Officer identity, appointment, assignment and role-grant validation through repositories.
- Investigation source resolution for an existing scoped case through the injected canonical resolver.

Not completed:
- Existing exported functions in `adoption.service.ts`, `hierarchy.service.ts`, `officer-governance.service.ts` and `investigation.service.ts` have not all been converted to injected implementations.
- The existing operational law-enforcement route module remains unmounted and still imports legacy services.
- Full officer lifecycle, hierarchy approval, case transitions, assignments and chronology have not been migrated into the active authority route graph.

No claim of complete service convergence is made.
