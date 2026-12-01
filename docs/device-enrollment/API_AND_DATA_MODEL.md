# Device Enrollment — API, Protocol and Data Model

All routes are mounted in the live router (`backend/src/routes/index.ts`). Identity, tenancy, ownership and enrollment level are always resolved server-side; request bodies are validated with strict Zod schemas (unknown fields → 400). Per-user rate limit 60 req/min on top of the global `/api` limiter; request bodies over 32 KiB → 413.

## 1. Installation protocol (v1)

| Item | Value |
|---|---|
| Algorithm | ECDSA P-256 + SHA-256 (ES256). Android Keystore (StrongBox/TEE), iOS Secure Enclave, WebCrypto (non-extractable). Verified with Node `crypto` (OpenSSL). |
| Public key | DER SubjectPublicKeyInfo, base64. Only P-256 accepted. |
| Key id | `base64url(SHA-256(SPKI))`, 43 chars, unique across all installations. |
| Signature | ASN.1 DER ECDSA-Sig-Value, base64 (web converts IEEE-P1363 → DER). |
| Proof of possession | UTF-8 lines: `SIMTRACE-POP-V1`, installationId, purpose, challenge, keyId |
| Canonical request | UTF-8 lines: `SIMTRACE-REQ-V1`, METHOD, path+query as received by the server (`req.originalUrl`, e.g. `/api/enrollment/...`), installationId, keyId, timestampMs, nonce, `base64url(SHA-256(raw body))` |
| Headers | `X-Simtrace-Installation`, `X-Simtrace-Key-Id`, `X-Simtrace-Timestamp` (13-digit ms), `X-Simtrace-Nonce` (22–64 base64url chars), `X-Simtrace-Signature`; iOS with App Attest also `X-Simtrace-App-Assertion` |
| Replay | ±300 s timestamp window; nonce stored as `_id = installationId:nonce` (unique) with TTL; App Attest assertion counter must strictly increase |
| Challenges | 32 random bytes, only SHA-256 stored, single use (atomic consume), 300 s TTL, bound to user + installation + purpose |
| Binding | Play Integrity `requestHash = base64url(SHA-256("SIMTRACE-PI-V1\n"+installationId+"\n"+challenge))`; App Attest `clientDataHash = SHA-256("SIMTRACE-AA-V1\n"+installationId+"\n"+challenge)` |

Verification order: headers → installation exists → installation belongs to the authenticated account → status active → key is the active key → timestamp window → signature → nonce insert → App Attest assertion (if attested) → restriction check (sensitive routes).

> Reverse proxies must not rewrite the request path or body, otherwise signatures will not verify.

## 2. Endpoints

### Consumer / installation — `/api/enrollment` (session auth)
| Method & path | Signed | Purpose |
|---|---|---|
| `POST /installations` | – | Create installation (server-issued UUID) + registration challenge |
| `POST /installations/:id/key` | PoP | Register public key (`publicKey`, `storageClaim`, `challenge`, `proofSignature`) |
| `GET /installations` | – | List own installations |
| `GET /installations/:id` | – | Full enrollment status (level, requirements, integrity, identifiers, capabilities, events, protection) |
| `POST /installations/:id/challenges` | ✓ | `{purpose: attestation | key_rotation | step_up}` |
| `POST /installations/:id/rotate-key` | ✓ sensitive | New key + PoP; old key → retired |
| `POST /installations/:id/step-up` | ✓ | Fresh session (≤10 min) + PoP clears `stepUpRequired` |
| `POST /installations/:id/revoke` | – | Owner (any session; lost device) or admin |
| `GET /installations/:id/ledger/verify` | – | Verify hash-chained event history |
| `POST /consumer/start` | ✓ | Create consumer enrollment |
| `POST /consumer/link-device` | ✓ sensitive | Link an owned canonical device |
| `POST /consumer/identifiers` | ✓ sensitive | IMEI/serial capture with provenance |
| `POST /consumer/attestation` | ✓ | Opaque Play Integrity token or App Attest object; server verifies |
| `PUT /consumer/capabilities` | ✓ | Report permission/capability states |
| `POST /capabilities/:capability/withdraw` | – | Withdraw consent |
| `POST /consumer/complete` | ✓ sensitive | Mark enrollment completed (level unchanged, server-computed) |
| `POST /enterprise/assignments/:id/accept` | ✓ sensitive | Assignee binds installation to a managed-device assignment |
| `GET /security/events`, `POST /security/events/:id/acknowledge` | – | Owner view / acknowledge only |
| `GET /devices/:deviceId/security` | – | Installations linked to an owned device |

### Enterprise — `/api/enterprise`
| Method & path | Auth | Purpose |
|---|---|---|
| `GET /organizations` | session | Caller's organisations + device-admin capability |
| `GET /organizations/:org/devices` | org admin | Dashboard (assignments, levels, compliance, events) |
| `PUT /organizations/:org/policy` | org admin | Versioned enrollment policy |
| `POST /organizations/:org/policy/exceptions` | org admin | Time-boxed (≤90 d) exception |
| `POST /organizations/:org/devices` | org admin | Enroll managed device |
| `POST /organizations/:org/assignments/:id/reassign` | org admin | Reassign (not for employee-owned) |
| `POST /organizations/:org/assignments/:id/lifecycle` | org admin | return / mark_lost / mark_stolen / mark_found / decommission / revoke_management |
| `POST /organizations/:org/assignments/:id/declaration` | org admin | Admin declaration (audit only; never satisfies L4) |
| `GET /organizations/:org/assignments/:id/compliance` | org admin | Compliance checks |
| `POST /organizations/:org/security-events/:id/resolve` | org admin | Resolve org-scoped events |
| `POST /management-evidence/:providerId` | HMAC | Signed MDM/EMM evidence: `X-Simtrace-Mdm-Timestamp`, `X-Simtrace-Mdm-Signature = hex(HMAC-SHA256(secret, ts + "." + rawBody))`; body `{eventId, organizationId, assignmentId, channel, managed, complianceState, observedAt, externalDeviceRef?}`; idempotent on `eventId` |

Organisation authority = `InstitutionalPartner.verificationStatus = verified` (not expired) and `status = active`; administrator = active `InstitutionalMember` with role `owner | institution_admin | security_admin` or permission `enterprise_devices:manage`. Non-members receive 404.

### Platform oversight — `/api/admin/enrollment` (role `admin`/`super_admin`)
`GET /overview` (aggregates + integration status), `GET /security-events?category=&state=`, `POST /security-events/:id/resolve`, `POST /installations/:id/revoke`. No raw or masked identifiers are returned.

### Account authentication — `/api/auth/oauth`
`GET /google` → `GET /google/callback` (state+nonce cookie, ID-token verification, fragment delivery `#oauth_token=`), `POST /apple/nonce`, `POST /apple` (`{identityToken, nonce}`), `GET /providers`.

## 3. Levels (server-computed, cumulative)

| Level | Requirements |
|---|---|
| L0 Identified | Account authenticated; installation initiated |
| L1 Enrolled | Active installation key (PoP-verified) + enrollment record bound to account |
| L2 Integrity checked | Verified, unexpired server-side attestation (Play Integrity / App Attest; iOS freshness extended by valid assertions) |
| L3 Identity corroborated | Linked canonical device + identifier with recorded provenance + no unresolved identity conflicts |
| L4 Enterprise managed | Enterprise track + verified org + authorised admin + approved channel + valid **signed** management evidence + active assignment to this user + policy + compliant |

Caps: revoked/compromised installation → L0; any open high/critical event → max L1. Consumer track never exceeds L3; web never exceeds L1 (no attestation).

## 4. Collections

| Collection | Purpose | Key indexes |
|---|---|---|
| `device_installations` | Installation identity, keys (active/retired/revoked), App Attest key state, restrictions | `keys.keyId` unique sparse; `userId,status,createdAt` |
| `device_enrollment_challenges` | Hashed single-use challenges | `challengeHash` unique; TTL on `expiresAt` (+1 h) |
| `installation_request_nonces` | Replay guard | `_id` unique; TTL |
| `device_enrollments` | Track, level, status, history | `installationId,track` unique |
| `device_enrollment_events` | Append-only hash chain (`computeAuditHash`) | `installationId,sequence` unique |
| `device_attestations` | Outcome + verdict metadata (no raw tokens) | `evidenceDigest` unique sparse |
| `device_capabilities`, `device_permission_history` | Capability state + append-only history | `installationId` |
| `device_risk_events` | Risk events with provenance, confidence, enforcement, resolution, audit ref | `dedupeKey` unique partial |
| `enterprise_device_assignments` | Ownership declaration, management channel, assignment history | `deviceId` unique where `isCurrent` |
| `enterprise_management_evidence` | Signed provider evidence / admin declarations | `assignmentId`, `organizationId` |
| `enterprise_enrollment_policies` | Versioned policy + exceptions | `organizationId` unique |
| `auth_nonces` | Apple sign-in nonces (hash only) | TTL |
| `deviceidentifierobservations` (existing) | + `installationId`, `provenanceAuthority`, new capture methods `os_api_reported`, `enterprise_management_channel`, `organization_import` | + `installationId` sparse |
| `auditlogs` (existing) | Unified schema (D2 fix) | unchanged + `resource,resourceId,createdAt` |

Ownership separation: personal owner = `devices.owner` (null for organisation-declared devices); organisation ownership = `ownershipDeclaration`; management authority = `managementChannel` + evidence; installation identity = `device_installations`.
