# Gate C — Resource Credential and Hardware Attestation

**Status: `implemented_unverified` / `blocked_external_dependency` for production enrollment**

## Implemented

- mTLS peer certificate raw-byte fingerprint lookup against active resource identity.
- Validity-window, participant approval and resource approval checks.
- Participant/resource organization or owner binding.
- Capability checks.
- Hardware attestation must be explicitly `hardware_attested` and unexpired for this authentication primitive.
- Attestation provider interface fails closed when unconfigured.
- Constant-time challenge-response comparison helper.

## Not implemented or certified

- No ingress proxy/service mesh was configured to require and validate client certificates.
- No certificate issuer, enrollment workflow, rotation worker or revocation distribution was deployed.
- No Android, Apple, TPM or Secure Element attestation provider was configured.
- No real hardware-backed test device or attestation evidence was available.
- No credential theft/replay adversarial integration tests were run.

## Release condition

Integrate certificate lifecycle at the actual ingress; bind issued credentials to a participant and resource; configure platform attestation providers; test expiry, revocation, theft, replay, tenant mismatch and capability escalation on real test resources.
