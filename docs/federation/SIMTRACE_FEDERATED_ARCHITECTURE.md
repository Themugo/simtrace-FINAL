# SIMTRACE Federated Detection Network Architecture

## Architecture principle

**Shared network, independent ownership, controlled federation.** SIMTRACE is the identity, trust, authorization, interoperability, coordination and audit layer. It does not own participant detection infrastructure or centralize participant raw operational databases.

## Participant domains

- `device_owner`: individual account-owned participation and resources.
- `law_enforcement`: agency-owned resources and case-scoped operations, accessed only through the separately governed Authority Data Plane when certified.
- `telecom`: operator-owned infrastructure and network capabilities.
- `insurance`: approved insurer-owned resources and claims-related capabilities.

Institutional participants map to the existing `InstitutionalPartner`; do not create a second organization directory. Device owners map to existing persisted accounts. A federation participant record is a scoped participation/trust record, not a replacement account or partner record.

## Logical planes

1. **Participant systems:** owner apps, agency systems, telecom OSS/BSS/network systems, insurer claims systems and their independently operated resources.
2. **Federation control plane:** participant verification, capability catalogue/grants, purpose and jurisdiction checks, trust status, integration configuration and governance.
3. **Federation exchange plane:** signed event envelopes, idempotency, acknowledgements, delivery/retry/dead-letter state and event provenance.
4. **Search coordination plane:** authorized search sessions, participant routing, participant acceptance/rejection, assignments, result correlation and expiration.
5. **Participant workspaces:** separate UI surfaces over the same participant-scoped contracts.
6. **Authority Data Plane:** separate runtime and storage boundary. Federation may exchange only approved, purpose-limited messages through an explicitly certified bridge; it does not mount authority routes into provider API.

## Ownership invariant

Every participant-owned resource has exactly one accountable owner:

- A device-owner resource has `ownerUserId` and no `organizationId`.
- An institutional resource has `organizationId` and no `ownerUserId`.
- It is linked to one `FederationParticipant` whose owner identity must match.
- Resource capabilities are constrained by active grants; resource registration alone does not grant access to any search or data.

## Authorization decision

Every sensitive operation requires all applicable checks:

1. Authenticated actor.
2. Verified actor-to-participant membership/ownership.
3. Approved participant status.
4. Active capability grant.
5. Matching purpose and jurisdiction.
6. Valid effective/expiry interval.
7. Required case reference.
8. Required consent reference.
9. Allowed resource type/data class.
10. Relevant legal authority and institutional policy where applicable.

Authentication is not authorization. A participant can reject any request. No response is not a negative detection result.

## Event envelope

Minimum exchange metadata:

- event reference and schema version;
- source and optional target participant;
- correlation reference;
- event type;
- purpose and authorization reference;
- idempotency key;
- payload digest and signature;
- expiry and receipt timestamps;
- lifecycle status and acknowledgement.

Sensitive payload and signature material are excluded from ordinary model serialization. Payloads must be minimized, encrypted in transit and protected at rest. The current schema is a persistence foundation; production cryptographic verification, key rotation, delivery workers and dead-letter operations remain implementation gates.

## Search lifecycle

`requested → authorization_review → routing → participant_pending → accepted/rejected → processing → results_received → correlated → completed/expired/cancelled`.

Each participant independently accepts or rejects its assignment. Observations remain leads with provenance and confidence; they never automatically mark a device found or recovered. Recovery status changes only through the existing verified recovery workflow.

## Data separation

- Participant private operational records remain with the participant.
- SIMTRACE stores the minimum coordination metadata and explicitly authorized shared results.
- Authority evidence and sensitive investigative records remain within the authority boundary.
- Raw telecom subscriber/network records are not copied into SIMTRACE by default.
- Insurer policy and claim files remain in insurer systems; SIMTRACE receives only approved claim/device association facts and authorized status events.

## Initial implementation status

The first federation model layer defines participant, capability grant, detection resource and federation event persistence. A fail-closed policy service evaluates participant approval, purpose, jurisdiction, grant validity, case/consent requirements and resource type. It is not yet wired to HTTP routes because trusted actor-to-participant binding and production signing-key lifecycle are not certified in this source checkpoint.
