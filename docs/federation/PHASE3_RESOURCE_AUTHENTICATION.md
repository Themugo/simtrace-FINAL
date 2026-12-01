# Phase 3 — Resource Authentication

Added resource identity metadata bound to a participant and canonical DetectionResource, including credential fingerprint, public key metadata, authentication method, attestation state, capabilities, validity and revocation fields. The model explicitly distinguishes hardware-attested, software-registered, owner-declared and unverified states.

The resource model is not itself an authentication mechanism. No hardware, manufacturer attestation provider, certificate authority, mTLS deployment or production credential issuer was available. Existing detection submission remains gated by trusted caller context and must not treat a scanner ID as authentication.

**Gate C: BLOCKED.** Implement and test certificate issuance, challenge/response or mTLS middleware, key rotation, attestation verification and resource revocation before enabling scanner submissions.
