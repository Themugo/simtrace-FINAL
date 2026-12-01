# Officer Verification Workflow

1. An authorized command officer creates an invitation for a specific active hierarchy unit.
2. The service checks authority state, inviter role/scope, unit status and personnel-identifier uniqueness.
3. A cryptographically random, single-use token is returned once; only its SHA-256 digest is stored. Delivery must use an approved secure government channel.
4. The invited person authenticates to an existing SIMTRACE account and accepts the token.
5. The account is linked to the officer identity; the status becomes PENDING_IDENTITY_VERIFICATION.
6. The linked account submits opaque identity evidence references and digests.
7. An authorized verifier in the same command scope reviews the evidence; a separate verified reviewer with a suitable active grant must be recorded.
8. Only then does the identity become VERIFIED.

Manual review is not an automated government registry check. Government identity provider integration is not implemented.
