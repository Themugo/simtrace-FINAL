# SIMTRACE — Evidence and Dispute Security Controls

## Evidence handling

- Accept only PDF, JPEG, PNG and WebP evidence metadata.
- Maximum declared upload size: 10 MB.
- Store only private provider object keys; never accept public URLs as evidence references.
- Hash and size are checked against provider metadata at upload completion.
- Evidence remains quarantined until malware scanning reports clean.
- Ordinary metadata APIs omit provider object keys and SHA-256.
- Download requires server-side authorization, `available` status and `clean` malware scan state; provider returns a short-lived private URL.
- No client endpoint can mark evidence clean.
- The active provider/scanner adapters are unconfigured and fail closed.

## Ownership and disputes

- Device registration does not establish verified ownership.
- IMEI possession, serial number, phone number, OTP or an opaque evidence reference alone cannot approve ownership.
- Competing claims are flagged and approval is blocked while another active claim remains.
- Active disputes are unique per device and set `securityHold`.
- Security hold blocks transfers and new delegation grants; ownership cannot silently change.
- Dispute reporter ownership reassignment requires clean private evidence and an authorized reviewer decision.
- Previous ownership history is retained.

## Authentication and session security

- Existing persisted User model is reused.
- Session-managed JWTs are stored by token hash, not raw bearer token.
- Session expiry and revocation are checked by middleware.
- Refresh rotates the persisted session token; logout revokes the current session; logout-all and password changes increment tokenVersion and clear sessions.
- Account lockout, auth rate limiting and IP failed-login tracking are applied.
- Disabled/suspended accounts are denied.

## Remaining controls

- Configure real private storage and malware scanning.
- Verify actual provider signed URL expiry and object ACLs.
- Configure retention, legal hold and secure deletion workflows.
- Configure database roles to prevent ordinary application roles from modifying/deleting audit records.
- Encrypt legacy IMEI/serial fields at rest and update all legacy consumers.
- Execute integration and penetration tests before production release.
