# Device Enrollment — Security Assessment

Scope: installation identity, consumer/enterprise enrollment, attestation verification, risk engine, OAuth hardening, web/mobile clients. Method: design review against the spec plus adversarial automated tests (`backend/__tests__/enrollment`, 110 tests). This is an internal engineering assessment, **not** an independent third-party penetration test.

## 1. Threats and controls

| Threat | Control | Evidence |
|---|---|---|
| Copied installation id used to impersonate a device | Requests must be signed by the platform-held key registered with PoP; id alone is useless | test "a copied installation identifier is not sufficient" |
| Stolen session token without device | Sensitive routes require installation signature; repeated failures → high event + step-up | tests "repeated signature failures…", step-up |
| Replay of signed requests / challenges / attestation | Nonce uniqueness + ±5 min window; single-use hashed challenges; evidence digest uniqueness; App Attest counter monotonicity | replay tests (nonce, challenge, attestation, assertion counter) |
| Key cloning across installations | Unique key id index; reuse → critical, earlier installation credentials revoked | test "duplicate public key…" |
| Forged integrity verdict from client | Only opaque evidence accepted; strict schema rejects extra fields; verdicts decoded via Google / verified against Apple chain server-side | test "ignores a client-submitted success boolean" |
| Token for another challenge / app / package | requestHash / clientDataHash binding; package, certificate, rpId, aaguid, counter checks | PI and App Attest negative tests |
| Cross-account installation misuse | Installation bound to account; foreign presentation → medium event without restricting the legitimate owner (anti-griefing) | test "presented by another account…" |
| IMEI enumeration / account disclosure | Generic conflict responses; conflicts never auto-link; other owners never returned | consumer + enterprise conflict tests |
| Raw identifier leakage | Enrollment stores only HMAC + masked values; not in responses, audit metadata, ledger, admin views | test "never exposes the raw IMEI…" |
| Tenant crossing | All enterprise queries scoped by organisation; non-members 404; org from server-side membership | tenant isolation tests |
| Organisation taking personal ownership | Organisation never written to `devices.owner`; BYOD ownership survives management revocation | BYOD tests |
| Unsigned/forged MDM evidence | HMAC-SHA256 over timestamp+raw body, 5-min window, idempotent event ids; admin declarations never satisfy L4 | webhook tests |
| Audit tampering | Hash-chained enrollment ledger with verification endpoint; AuditLog writes failing → request fails (503) | ledger tamper test |
| OAuth login CSRF / account takeover | State+nonce bound to HttpOnly cookie; ID token verified; linking requires `email_verified`; one federated identity per account; token in fragment | OAuth tests |
| Permission-based false positives | Permission denial is not a risk signal; network changes informational; automatic revocation only for high-confidence signals; de-duplication | risk tests |
| Surveillance creep | Microphone never requested in enrollment; background location requires foreground + explicit consent; web cannot claim background location | capability tests |

## 2. Findings fixed during this milestone (pre-existing)
D1 API boot crash (duplicate `User` model) · D2 every audited device operation returned 503 (conflicting `AuditLog` schemas) · D3–D6 OAuth weaknesses · CORS blocked `X-Simtrace-*` headers · web production build failed (`redirect` shim) · web API base URL define pattern. Details in E1 report and commit history.

## 3. Residual risks
| ID | Risk | Severity | Recommendation |
|---|---|---|---|
| R1 | MDM/EMM webhook secrets are per provider, not per organisation: a compromised provider secret could submit evidence for any organisation's assignment | Medium | Bind providers to organisations in policy (`allowedProviders`) before onboarding multiple tenants per provider |
| R2 | Web installation keys are software keys in the browser profile (malware on the host can use them in-session) | Medium (accepted) | Web capped at L1; sensitive recovery actions should require mobile L2+ |
| R3 | Legacy raw IMEI stored in `devices.imei` (pre-existing) | Medium | Planned migration to HMAC-only with encrypted escrow, after review |
| R4 | Native modules not compiled or run on devices in this environment | High until certified | EAS build + real-device certification (Android TEE/StrongBox, iOS SE, App Attest prod) |
| R5 | Persistence verified only against in-memory store validated by Mongoose schemas; no MongoDB integration run | Medium | Run suites against MongoDB replica set in CI |
| R6 | Apple sign-in route depends on MongoDB nonce store; route not exercised in tests (shared ID-token verifier is) | Low | Add integration test with MongoDB |
| R7 | Step-up relies on session recency (`iat`); no second factor | Low | Integrate existing 2FA (`speakeasy`) into step-up |
| R8 | Clock skew on devices beyond ±5 min blocks signed requests | Low | UI already explains; consider server time hint endpoint |
| R9 | Risk thresholds are static rules, not tuned on production data | Low | Review after pilot; keep high-confidence-only automatic revocation |

## 4. Claims explicitly not made
SIMTRACE does not detect every cloned IMEI; a valid Luhn check is not proof of authenticity; Google/Apple sign-in is not device integrity; no live telecom, insurer, police or MDM integration exists; no simulator or static check is represented as device certification.
