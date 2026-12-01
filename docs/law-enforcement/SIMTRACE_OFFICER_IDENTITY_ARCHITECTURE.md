# Officer Identity Architecture

`GovernmentOfficerIdentity` is the canonical government-person identity and is distinct from the existing SIMTRACE `User` account. The link is a unique `linkedUserId` created only after invitation acceptance; verification is a separate transition. Personnel identifiers are stored as HMAC-SHA256 digests using `OFFICER_IDENTIFIER_HMAC_KEY`, with only the final four characters retained for display. The HMAC key must be provisioned outside source control and rotated under a documented key-management process.

Identity states: INVITED, PENDING_IDENTITY_VERIFICATION, IDENTITY_EVIDENCE_SUBMITTED, UNDER_VERIFICATION, VERIFIED, REJECTED, VERIFICATION_EXPIRED, SUSPENDED, REVOKED. Only authorized verification services can mark an identity VERIFIED. Identity evidence is referenced by opaque reference and SHA-256 digest; this phase does not create a new document vault.
