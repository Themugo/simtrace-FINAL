# Access Review and Privileged Account Lifecycle

## Review cadence
- Quarterly: all active privileged access.
- On role change: review immediately.
- On departure/contract end: revoke promptly according to organizational offboarding policy.
- After a security incident: targeted review of affected accounts and credentials.

## Review questions
- Is the account still required?
- Is the organization scope correct?
- Is the role/permission set still appropriate?
- Is the account attributable to one named person/service identity?
- Has MFA/strong authentication been maintained where supported?
- Are there stale service accounts or unused privileges?

Record decisions in `access_reviews` and `privileged_account_reviews` where applicable. Retain reviewer, timestamp, decision and justification.
