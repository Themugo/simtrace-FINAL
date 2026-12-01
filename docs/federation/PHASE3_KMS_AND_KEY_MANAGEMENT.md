# Phase 3 — KMS and Key Management

Added `FederationKmsProvider` contract and `UnconfiguredFederationKmsProvider`. The contract supports provision, sign and revoke operations using provider references; private key bytes do not cross the application interface. Added managed-key metadata for provider, key reference, public key, fingerprint, status, validity, rotation and revocation.

The adapter deliberately fails closed. Configuring a provider name without a certified adapter throws `FEDERATION_KMS_ADAPTER_UNAVAILABLE`. No AWS/GCP/Azure/HSM SDK integration, cloud identity, HSM tenancy or provider credentials were available in this execution. Existing participant-managed Ed25519 key registration remains separate and is not production KMS custody.

**Gate B: BLOCKED.** Do not activate production signing until a provider-specific adapter, provider-side key generation, IAM policy, audit trail, rotation and compromise tests are installed and independently verified.
