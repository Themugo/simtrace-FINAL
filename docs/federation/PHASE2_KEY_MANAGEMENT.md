# Phase 2 key management

Implemented public-key registration, key listing, participant self-revocation, admin approval, Ed25519 canonical-payload verification, SHA-256 fingerprints and key lifecycle fields. The API accepts public keys only; private key material is never persisted by these models or returned by the API. Development key generation exists as an explicitly labelled helper.

**Blocker:** no production KMS/HSM adapter, secure participant key provisioning ceremony, dual-control key rotation workflow, or managed key custody is implemented. Keys are not production-certified. Admin approval endpoint is a single-admin gate, not maker-checker.
