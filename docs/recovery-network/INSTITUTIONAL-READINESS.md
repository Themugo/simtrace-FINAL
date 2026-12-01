# Institutional integration readiness (workstream H, gate G8)

**Status: designed, not activated.** No telecom, insurance or law-enforcement source contributes recovery evidence. There is:
- no route;
- no registry entry;
- no configuration switch.

`backend/src/services/recoveryNetwork/institutionalSources.ts` defines the contracts and a fail-closed gate (`assertInstitutionalSourceActive`). Unit tests check two things: the registry ships empty, and every activation gate is required.

## Contracts

| Source | Would contribute | Never contributes |
|--------|------------------|-------------------|
| `telecom_network_observation` | For an **active canonical case the partner is authorised for**: the keyed-hash device identifier seen on the network, the observation time, and a serving-cell area (geohash with stated precision). | Subscriber identity (IMSI/MSISDN), call or data records, free search across devices. |
| `insurer_claim_status` | Claim status for a case the owner has linked to their policy (filed, approved, settled, closed). | Policy-holder personal data beyond the link the owner made, or autonomous claim decisions. |
| `law_enforcement_custody` | That an authority holds the device (custody record reference) for an assigned case. | Investigation material, or the identities of participants. |

Every submission is to be:
- keyed-hashed for identifiers (per-partner HMAC key, never raw IMEI);
- detached-signed with the partner's registered key;
- bound to one canonical case;
- recorded as case evidence with source labelling.

Owners would see the source label, never partner references.

## Activation gates (all required, per partner and per source kind)

1. `partnerApprovalRef`: a signed partnership and data-sharing agreement.
2. `legalAuthorityRef`: the lawful basis, a DPIA, and the authority instrument where applicable (Kenya Data Protection Act 2019; the partner's licence conditions).
3. `credentialsProvisionedRef`: the partner signing key registered through a recorded key ceremony.
4. `signedTestEvidenceRef`: a signed end-to-end test report from staging.
5. `releaseApprovalRef`: formal release approval (change record).

Activation is a reviewed code change that adds a registry entry with all five references. It is deliberately not configuration. G8 stays **blocked by external approvals** until a partner completes the gates.

## Existing institutional surfaces (unchanged)

The insurance portal, the telecom workspace and the police workspace keep their current fail-closed behaviour; see `validate:insurance-portal` and `validate:federated-operations-phase3`. The recovery network adds one thing for authorities: **assigned reviewers** (role `law_enforcement`, assigned to the case) can view precise sighting evidence under audit (`GET /api/admin/recovery-network/cases/:caseId/sightings`).
