# Phase 4 Gap and Dependency Register

| Area | Finding | Treatment | Status |
|---|---|---|---|
| Canonical device | Existing Device + HMAC identifier service | Reused | Implemented |
| Serial lookup | No confirmed keyed serial lookup | Not exposed | Safely deferred |
| Incident source | LostDeviceReport exists | Referenced, not copied | Implemented |
| Case model | No suitable national police case model | Added PoliceInvestigationCase | Implemented |
| Case events | No case-specific immutable event stream | Added PoliceInvestigationEvent | Implemented |
| Officer access | Phase 3 actor resolver | Reused | Implemented in services |
| Case assignment | Needs target appointment, assignment and grant checks | Added | Implemented |
| Chronology | Existing generic investigator projection too broad | Hardened; separate case projection | Implemented with partial source coverage |
| Evidence | Existing DeviceEvidence/custody system | Metadata-only references | Partial; no new upload/download workflow |
| Notifications | Existing notification infrastructure | Not wired to case transitions | Deferred pending reliable outbox contract |
| Operational release | Adoption service intentionally disables operations | All Phase 4 endpoints remain 503 | Safely gated |
| Frontend workstation | Adoption-pending UI remains active | No fabricated active workspace | Deferred until release and API runtime verification |
| Database | MongoDB transaction required | Additive index migration supplied | Not run; DB URI unavailable |
| Runtime certification | Dependencies absent in foundation | Install/typecheck/tests attempted separately | Pending/blocked as reported |
