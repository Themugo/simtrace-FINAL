# Government Adoption Architecture

Adoption is represented independently from SIMTRACE platform roles. The adoption record moves through an explicit state machine: `AWAITING_GOVERNMENT_ADOPTION` → `APPLICATION_RECEIVED` → `EVIDENCE_UNDER_REVIEW` → `ADOPTION_VERIFIED` → `APPROVED_FOR_TESTING` → `TESTING_ONLY` → `APPROVED_FOR_PRODUCTION` → `ACTIVE`, with `SUSPENDED` and terminal `REVOKED` paths.

The initial bootstrap creates only an `ADOPTION_VERIFIED` authority record and its national authority root unit. It does not activate police operations. The status endpoint always reports `operationalAccessEnabled: false` in this phase. A separate future release process is required even after government adoption is verified.

Adoption evidence is represented by a reference, SHA-256 digest, issuing body, legal mandate reference, signer/key identifiers, jurisdiction, issue/expiry dates, nonce, policy version and independent approval attestations. Private evidence files must be stored in an approved private document store; this implementation does not create public document URLs or claim document custody has been certified.
