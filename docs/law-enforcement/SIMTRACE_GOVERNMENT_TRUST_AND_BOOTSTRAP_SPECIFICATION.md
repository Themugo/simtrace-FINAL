# Government Trust and Bootstrap Specification

`backend/scripts/bootstrap-government-authority.ts` is an out-of-band maintenance utility, not an HTTP endpoint. It accepts one JSON envelope containing `payload` and a base64 detached `signature`. The payload is JSON-stringified in insertion order and signed by the government-controlled key. Supported algorithms are Ed25519 and RSA-SHA256.

The government signing public key is read from `GOVERNMENT_ADOPTION_PUBLIC_KEY_PATH`; its expected identifier must match `GOVERNMENT_ADOPTION_PUBLIC_KEY_ID`. Both are provisioned out of band. Each approval is independently signed and verified against a PEM public key in `GOVERNMENT_APPROVAL_KEYS_DIR`, keyed by a safe key ID. No private key, test key or public key is bundled. The verifier checks the authority signature and each independent approval signature, schema version, required identifiers, SHA-256 instrument digest, issue/expiry window, nonce and three distinct approval actors with roles `LEGAL_VERIFIER`, `SECURITY_APPROVER`, and `PRODUCTION_AUTHORIZER`.

The bootstrap refuses duplicate authority IDs, duplicate nonces and a second root authority. It uses a MongoDB transaction, writes the authority as `ADOPTION_VERIFIED`, creates a root hierarchy unit, and appends a hash-linked governance event. The script never sets the government authority to `ACTIVE`; it creates the root governance unit as a structural anchor while the adoption record remains `ADOPTION_VERIFIED`.

Run only after formal government key provisioning and legal/security review. Example command shape: `GOVERNMENT_ADOPTION_PUBLIC_KEY_PATH=/secure/path/government-public.pem npm run law-enforcement:bootstrap -- <signed-artifact.json>`. Do not place the private key in the SIMTRACE host.
