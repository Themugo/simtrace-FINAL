# Institutional Schema Inventory

## Extracted into side-effect-free schema modules

| Schema/model | Collection behavior | Schema module | Authority factory | Notes |
|---|---|---|---|---|
| GovernmentAdoption | Mongoose default `governmentadoptions` | `lawEnforcementGovernance.schema.ts` | Yes | Unique authorityId and artifactNonce; jurisdiction/state index |
| GovernanceEvent | `governanceevents` | same | Yes | Unique sequence/eventHash; resource chronology index |
| GovernanceUnit | `governanceunits` | same | Yes | Unique authority/jurisdiction/officialCode; hierarchy indexes |
| GovernmentOfficerIdentity | `governmentofficeridentities` | `lawEnforcementOfficer.schema.ts` | Yes | Identity digest and account-link constraints retained |
| OfficerInvitation | `officerinvitations` | same | Yes | Token digest and expiry fields retained |
| GovernmentOfficerAppointment | `governmentofficerappointments` | same | Yes | Appointment lifecycle retained |
| GovernmentOfficerAssignment | `governmentofficerassignments` | same | Yes | Assignment lifecycle retained |
| OfficerSupervisorRelationship | `officersupervisorrelationships` | same | Yes | Independent relationship lifecycle retained |
| OfficerRoleGrant | `officerrolegrants` | same | Yes | Effective-dated grants retained |
| OfficerBootstrapNonce | `officerbootstrapnonces` | same | Yes | Unique nonce retained |
| PoliceInvestigationCase | Explicit `police_investigation_cases` | `policeInvestigationCase.schema.ts` | Yes | Cross-domain ObjectId refs remain unresolved |
| PoliceInvestigationEvent | Explicit `police_investigation_events` | same | Yes | Unique authority/idempotency index retained |

## Not yet authority-bound

- `institutional.model.ts`: mixed institutional partner/member/agreement/authorization/access/compliance/provider integration/evidence/audit schemas. Existing business, repairer and institutional portal code imports these models. Domain ownership must be split deliberately before cutover; no wholesale move is safe.
- `deviceEvidence.model.ts`: used by provider device/evidence workflows and investigation chronology. It is not safe to bind the same model to two databases without a canonical metadata contract.
- `evidenceCustodyEvent.model.ts`: currently coupled to provider-side evidence metadata and custody services; deferred to Stage 1F.
- `notificationOutbox.model.ts`, `notification.model.ts`, `notificationDelivery.model.ts`, `notificationPreference.model.ts`: mixed provider and institutional notification paths; deferred to Stage 1G.
- `auditLog.model.ts` and `InstitutionalAuditEvent`: distinct audit paths; institutional persistence cutover deferred to Stage 1H.

## Consumers and transaction notes

Legacy adoption, officer governance, hierarchy and investigation services still import compatibility model wrappers. Those wrappers intentionally preserve the old default-connection exports for existing code and therefore are not evidence of service cutover. The authority runtime does not mount operational routes and remains fail-closed.

