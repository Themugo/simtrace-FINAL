# Shared schema ownership inventory

## Result: PARTIAL — known boundary blockers remain

The inherited Stage 1C boundary audit identifies seven globally registered model files still requiring connection-bound ownership treatment:

- `deviceEvidence.model.ts`
- `evidenceCustodyEvent.model.ts`
- `institutional.model.ts`
- `lawEnforcementGovernance.model.ts`
- `lawEnforcementOfficer.model.ts`
- `notificationOutbox.model.ts`
- `policeInvestigationCase.model.ts`

The authority model factory currently explicitly registers 12 authority model names from side-effect-free schemas for governance/adoption, officers and investigation cases/events. This does not establish that all legacy global registrations have been eliminated.

Ownership classification must be finalized against actual writers/readers and provider commercial dependencies before any cutover. In particular, partner/member/agreement/access/scope records must not be moved solely because they have institutional naming. No production data migration was attempted.
