# Secret and Key Rotation Procedure

## Inventory
Track each credential with: name, purpose, owner, provider, environments, last rotation, next rotation, emergency contact and revocation method. Never record the secret value itself.

## Standard rotation
1. Open a change record.
2. Generate a new credential using the provider's secure mechanism.
3. Store it in the approved deployment secret manager.
4. If overlap is supported, keep the old credential active during deployment.
5. Deploy and verify health, readiness and the affected dependency.
6. Revoke the old credential.
7. Verify the old credential no longer works.
8. Close the change with timestamps and evidence.

## Emergency rotation
For suspected compromise, declare an incident, revoke/rotate immediately, deploy the replacement, review access/logs, and document all actions afterward.

## Prohibited
- secrets in Git;
- secrets in frontend code/bundles;
- secrets in screenshots or tickets;
- credentials shared through chat;
- reusing production secrets in development.
