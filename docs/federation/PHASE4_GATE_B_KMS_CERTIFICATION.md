# Gate B — KMS/HSM Certification

**Status: `blocked_external_dependency`**

The Phase 3 KMS provider boundary remains fail-closed. No provider was selected by the deployment owner and no provider credentials, workload identity, KMS project/account, key policy or test environment were present.

No production key was provisioned, signed, rotated or revoked. No provider integration test is claimed.

## Required input

Select one provider (AWS KMS, Google Cloud KMS, Azure Key Vault Managed HSM, HashiCorp Vault/HSM or another approved provider), provide a non-production account/project and workload identity setup, specify key algorithm and signing contract, and approve key lifecycle/retention policy.

## Release condition

Implement the selected provider adapter; prove provision/public-key retrieval/signature verification/tamper rejection/rotation/historical verification/revocation/provider outage/permission denial; inspect logs and storage for private-key leakage. Keep production signing disabled until this evidence exists.
