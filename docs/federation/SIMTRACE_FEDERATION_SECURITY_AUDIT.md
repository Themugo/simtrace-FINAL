# SIMTRACE Federation Security Audit — Initial Foundation

## Implemented in this checkpoint

- Participant owner identity is constrained to exactly one individual account or institutional organization.
- Device-owner participants must be account-owned; institutional participant types must be organization-owned.
- Detection resources must have exactly one individual or organization owner.
- Capability grants are bound to participant, capability, purpose, jurisdiction, status and validity window.
- Policy service fails closed for missing authorization context, unapproved participant, jurisdiction mismatch, missing grant, required case/consent references and resource-type mismatch.
- Federation event payload and signature fields are excluded from default model selection.
- Event idempotency is scoped to source participant and idempotency key.
- Existing detection observations continue to hide identifier hashes and coordinates by default.
- Existing provider/authority route separation is unchanged.

## Not yet certified

- Actor-to-participant membership resolution from live authentication context.
- Signing-key provisioning, rotation, revocation and cryptographic verification.
- Encrypted event payload storage and key management.
- Event delivery workers, retries and dead-letter processing.
- Cross-tenant API isolation under live routes.
- Legal-authority validation integration.
- Consent reference validation against authoritative consent records.
- Database-backed integration tests and production index rollout.
- Independent security penetration test.

## Release position

**Not production-ready.** No public federation intake route is mounted. Do not expose federation events or resource registration until the outstanding identity, cryptographic, consent/legal authority and tenant-isolation controls are implemented and tested.
