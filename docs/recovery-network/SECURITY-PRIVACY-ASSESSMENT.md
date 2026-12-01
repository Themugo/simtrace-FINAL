# Recovery network: security and privacy assessment (G6 input)

Scope: workstreams A–H as delivered on branch `recovery-network`. This is an engineering self-assessment, **not an independent certification**. G6 requires an independent review; see `RELEASE-GATES.md`.

Evidence keys:
- **[B]** backend `__tests__/recovery-network/*` (vitest)
- **[BM]** the MongoDB replica-set suite (runs in CI; blocked in the sandbox)
- **[M]** mobile jest
- **[W]** web vitest
- **[E]** Playwright

## Mandatory rules (section 3 of the programme)

| Rule | Implementation | Evidence |
|------|----------------|----------|
| Explicit, revocable consent | Versioned consent texts come from `GET /recovery-network/consent`. Clients must echo the exact version: stale versions are rejected, and the mobile app refuses to join if the terms changed. Owners withdraw protection (resolution stops immediately). Participants withdraw with the account session alone, offline-safe on mobile. | [B] "rejects stale consent versions…", "supports participant withdrawal…", "stops resolving immediately…"; [M] "joins only with the consent version…", "withdraws locally even when offline…"; [W]/[E] consent and revocation journeys |
| No permanent identifiers broadcast | The token is an HMAC of the secret, key version and epoch, truncated to 16 bytes, and rotates every 15 min at a global boundary. It contains no IMEI, serial, phone number, IMSI, ICCID or account id. The Android advertisement omits device name and TX power. | [B] "rotates tokens every epoch and never embeds permanent identifiers"; [M] shared vectors |
| The observer's position is not the device's location | The owner sees an "approximate area near a participating phone — not a confirmed device location", coarsened to a cell centre with widened uncertainty. Labels and source appear everywhere. A single observation's confidence is capped at 0.7. | [B] "shows the owner an approximate, labelled area…", "caps single-observation confidence…"; [W]/[E] map and labels |
| Never trust caller `integrityVerified` | It is derived only from server-side signature and attestation verification. Caller integrity flags and raw identifiers are rejected (`.strict()` schemas). | [B] "refuses caller-supplied integrity flags and raw identifiers" |
| Scanners authenticated by installation credentials; signatures verified server-side | ES256 `SIMTRACE-REQ-V1` over method, path, installation, key, timestamp, nonce and body digest, plus scanner-to-installation binding. | [B] "rejects unsigned, tampered and cross-account uploads" |
| Timestamp, nonce and replay protection | A timestamp window and a nonce store from the enrollment layer reject replayed requests. `eventRef` uniqueness turns repeats into duplicates. Captured tokens replayed outside their rotation window do not resolve. | [B] "rejects a replayed nonce…", "rejects a captured token replayed outside its rotation window" |
| Credential rotation, expiry, suspension and revocation | Beacon key versions run 180 days plus grace. Scanner expiry and renewal, admin suspension, reinstatement and revocation are supported. The mobile app stops on `SCANNER_REVOKED`, `SCANNER_EXPIRED` or `SCANNER_NOT_AUTHORIZED`, and deletes the beacon secret when the server reports the credential inactive. | [B] "expires credentials…", "supports … suspension, reinstatement and revocation", "expires scanner participation…"; [M] revocation tests |
| Sensitive identifiers protected | Keyed HMAC for IMEI and other identifiers. Beacon secrets are envelope-encrypted under a KEK held in a secret file, and the index and participant keys are HKDF-derived, so a database dump alone cannot resolve tokens. Positions use AES-256-GCM. The mobile queue uses encrypt-then-MAC with keystore keys. | [B] "issues a secret once … wraps it at rest"; [M] "encrypts at rest and detects tampering" |
| Case evidence and legal holds preserved | Sightings have no TTL. The evidence-deleting 90-day TTL is replaced (migration 0002); case-linked observations are un-anchored first, and rollback refuses to restore the old TTL. Retention starts at closure and is blocked by legal holds at case and sighting level. | [B] "retains evidence while the case is active…never purges under legal hold"; [BM] migration 0002 |
| No cross-account or cross-case access | Owner endpoints are scoped to the verified owner and their case. Reviewer access requires an admin or the assigned law-enforcement reviewer, under audit. | [B] "prevents cross-account and cross-case access…" |
| Sensitive operations audited | Audit entries are recorded for: protection on/off, beacon provisioning, scanner state changes, owner and reviewer sighting views, and legal hold set/release. | [B] audit assertions within the above |
| No covert tracking of people | Only devices with an **active owner-reported case** and **active owner consent** resolve. Beacons of devices that are not lost resolve for nobody. Matching is never revealed to scanners. Self-detection is rejected. Unmatched telemetry is discarded without position and expires in 7 days. | [B] "does not resolve beacons of devices that are not lost…", "never turns an unmatched observation into a sighting…", "rejects self-detection…" |
| Scanner and owner identities never revealed to each other | Upload results show only accepted/duplicate/rejected. Notifications and owner views carry no participant data. Corroboration uses a keyed per-person digest. | [B] "matches … privately"; [W]/[E] "never identified to you" and no-identifier text checks |

## Threat review (STRIDE summary)

| Threat | Mitigation | Residual risk |
|--------|-----------|---------------|
| A stalker registers someone else's device to track them | Protection requires verified ownership and the device's **own** bound installation; a lost case can be opened only by the verified owner. Existing dispute and transfer locks block reports. | Medium. It depends on the strength of ownership verification (existing E1–E7 controls). Abuse reports go to admin review. |
| Spoofed sightings to mislead an owner | Signed installations, attestation weighting, rate limits, impossible-travel and mock-location checks, and a single-observation ceiling with corroboration by distinct people. | Medium. A participant with several real accounts on attested phones could still fabricate corroboration; per-person digests limit it to accounts, not people. |
| Token replay or relay (capture a beacon, replay it elsewhere) | Epoch-bounded resolution and travel checks. | A real-time relay within the same epoch is not prevented (inherent to BLE beacons). |
| Linking a device across rotations (passive observer) | Global epoch rotation and no static identifiers. | Android chooses the BLE address; if it does not change at rotation, consecutive tokens can be linked. This is an OS limitation, documented. |
| Database exfiltration | Secrets are wrapped under a KEK held outside the database; tokens are indexed by keyed digest; positions and identifiers are encrypted or hashed. | KEK compromise together with a database dump would expose secrets: protect and rotate the KEK (manual procedure, see handover). |
| Participant de-anonymisation by the owner | The owner sees only a coarse cell, labels and no participant data. | Low. In sparse areas a coarse area plus a time can still hint at a participant's location. |

## Findings and open items (carried into the release gates)

1. **Independent penetration test and privacy (DPIA) review** of the new endpoints and the mobile module: not performed.
2. **`devices.imei` raw column** is still present: registration and its unique index depend on it. Retirement needs a dedicated migration of those paths (see `MIGRATIONS.md`).
3. **KEK rotation** is manual (re-wrap the credentials). No KMS adapter is active.
4. **Physical-device validation** of BLE behaviour and battery impact is not performed (G4).
5. **Legacy `sightings`/`recoverycases` collections** remain until a retention decision is made. 0004 provides archive and redaction.
6. The **unrouted control-centre prototype** (`components/control-centre/*`, `lib/networkData.ts`, `lib/siteConfigStore.ts`) still contains illustrative hard-coded figures. It is not rendered by any route; delete it or wire it to real metrics before any use.
