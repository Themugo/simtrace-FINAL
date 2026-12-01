# Independently Verify a SIMTRACE Evidence Manifest

1. Obtain the complete JSON response from `POST /api/devices/:deviceId/evidence/:evidenceId/export-manifest` and save it as `evidence-manifest.json`.
2. Obtain the response's `manifest` object, SHA-256 digest, Ed25519 signature and SPKI public key. The response includes all four.
3. Run with Node.js:

   `node backend/scripts/verify-evidence-manifest.mjs evidence-manifest.json`

4. A valid response reports `valid: true`, the manifest digest, evidence ID and custody event count. Any content modification invalidates the digest/signature.
5. Independently verify each custody event by recomputing the canonical SHA-256 hash chain and checking sequence continuity, `previousEventHash` links and final head hash.

## Key trust

The public key returned in the manifest allows cryptographic verification but does not, by itself, establish that the key belongs to SIMTRACE. Before relying on a manifest, obtain and authenticate the expected public key through a separate trusted channel or a published key registry. Key rotation and revocation must be managed operationally.

The manifest is a metadata and custody snapshot, not a copy of original evidence bytes. Compare the original evidence file's SHA-256 against the manifest separately. A valid signature does not prove authorship, truthfulness, source-device clock accuracy or legal admissibility.

## Key generation

Generate an Ed25519 private key outside the repository:

`openssl genpkey -algorithm ED25519 -out evidence-manifest-private.pem`

Inject its PEM contents into `EVIDENCE_MANIFEST_PRIVATE_KEY` using the deployment secret manager. Do not commit the key or include it in project archives. Back it up and rotate it under a documented key-management policy.
