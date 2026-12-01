# SIMTRACE Participant Ownership Model

| Participant | Canonical owner identity | Resource ownership | Operational control |
|---|---|---|---|
| Device owner | Existing persisted user account | `ownerUserId` | Owner controls voluntary participation and own resources. |
| Law enforcement | Existing verified InstitutionalPartner agency | `organizationId` | Agency controls staff, field resources and case-scoped operations inside certified Authority Data Plane. |
| Telecom | Existing verified InstitutionalPartner operator | `organizationId` | Operator controls network infrastructure, provider adapter, network data and operator-side actions. |
| Insurance | Existing verified InstitutionalPartner insurer | `organizationId` | Insurer controls approved insured-device resources and claims workflows. |
| SIMTRACE | Platform governance identity | SIMTRACE federation services only | Controls federation policy and exchange infrastructure, not participant resources or raw participant databases. |

## Ownership rules

- A resource must have exactly one owner identity: an individual owner account or an institutional organization.
- Institutional participants are not interchangeable: telecom, law enforcement and insurance remain distinct categories and purposes.
- Participant status and resource status are separate lifecycle states.
- A participant's approved status does not automatically approve every resource or capability.
- A capability grant is bound to participant, capability, purpose, jurisdiction, validity interval and optional case/consent/resource constraints.
- Ownership transfer, participant suspension and credential revocation must be auditable.
- SIMTRACE administrators cannot use federation governance permissions as unrestricted participant data access.
