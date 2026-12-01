# Phase 6 Security and Privacy Verification

## Controls added

- Authenticated existing device router is reused; no public evidence endpoint was added.
- Existing device authorization is checked before evidence metadata, custody history, verification, manifest export and download authorization.
- Reviewer-only legal-hold changes require a reason.
- Private storage and scanner adapters continue to fail closed when unconfigured.
- Event hashes cover custody metadata and previous-event linkage.
- MongoDB transaction plus optimistic sequence/head matching is required for custody appends.
- Manifest signing uses Ed25519 and returns the public SPKI key for independent verification.
- UI no longer claims covert camera activation, fabricates file hashes, simulates custody events, generates fake signed links or calls a generated document court-admissible.
- Legacy in-memory evidence registration and synthetic storage URLs are disabled.

## Residual risks / unverified controls

- No database-level immutable collection or independently retained checkpoint store is configured.
- Database administrator compromise can rewrite a chain and its stored head; independent checkpoints are required to detect this.
- Private storage and malware scanner are unconfigured; upload flow must remain unavailable/quarantined.
- Ed25519 private-key provisioning, access controls, rotation and backup are operational requirements not verified here.
- Source capture metadata is not independently authenticated.
- Actual object download completion is not observable from the current short-lived URL authorization event; the chain records `DOWNLOAD_AUTHORIZED`, not a confirmed download.
- Export currently signs a metadata/custody manifest only; original bytes are not bundled.
- Transactional guarantees require MongoDB replica-set or sharded deployment and were not integration-tested.
- Legal admissibility is not established by the software.
