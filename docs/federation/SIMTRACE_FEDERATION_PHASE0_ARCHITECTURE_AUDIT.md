# SIMTRACE Federation Phase 0 — Source Audit

**Audit date:** 2026-11-30  
**Source:** `SIMTRACE-PHASE5-DETECTION-FOUNDATION-CHECKPOINT-20261130.zip`  
**Source SHA-256:** `2ee3166a36364ef5513dd5d8a54cab803a861c75dc85a13f252b5a1aec996fff`  
**Git remote verification:** Not possible in this execution environment; DNS resolution for `github.com` failed. The extracted ZIP is not a Git working tree and has no commit metadata.

## Executive result

The checkpoint contains a substantial SIMTRACE application with separate provider and Authority Data Plane entry points, existing institutional governance models, a fail-closed telecom adapter contract, canonical device/recovery records, and a Phase 5 observation-only detection foundation. It does **not** yet contain an operational federation layer for participant-owned detection resources, event exchange, or coordinated searches.

The active provider route index is `backend/src/routes/index.ts`. It mounts provider routes but does not mount `institutional.routes.ts` or authority routes. This separation must be preserved. `backend/src/authority.server.ts` and `authority.app.ts` are distinct authority runtime entry points; authority readiness and release gates must remain independently enforced.

## Existing reusable foundations

- `InstitutionalPartner`, `InstitutionalMember`, `InstitutionalAgreement`, `InstitutionalScopeGrant`, `InstitutionalAuthorization`, `InstitutionalLegalAuthority`, `InstitutionalAccessRequest`, `InstitutionalEvidence`, `TelecomProviderIntegration`, and `InstitutionalAuditEvent` in `backend/src/models/institutional.model.ts`.
- Canonical `Device` and `LostDeviceReport` models.
- `DeviceDetectionObservation` with privacy-hidden identifier hash and coordinates, source allowlist, observation freshness and 90-day TTL.
- `validateDetectionSubmission` and `recordDetectionObservation`; the caller must supply a trusted scanner principal. The service does not authenticate scanners, match devices or transition recovery state.
- Provider-neutral `TelecomProviderAdapter` and fail-closed `UnconfiguredTelecomAdapter`.
- Existing personal, institutional, law-enforcement, business and repairer pages.

## Runtime and portal findings

| Area | Observed state | Consequence |
|---|---|---|
| Provider API | Active route index is `backend/src/routes/index.ts` | Federation endpoints must be deliberately mounted after actor/tenant authorization is proven. |
| Institutional API | `institutional.routes.ts` exists but is not mounted in provider route index | Do not expose it by shortcut or infer its production readiness. |
| Authority plane | Separate app/server and authority repositories/services exist | Keep independent database, identity, evidence and release boundaries. |
| Telecom | Adapter contract exists; unconfigured adapter returns offline/unsupported | No live network capability can be claimed. |
| Detection | Observation model and validation/persistence service only | Missing scanner identity lifecycle, resource ownership, grants, signed intake and search orchestration. |
| Telecom portal URLs | `/telecom/dashboard` and `/telecom-portal` redirect to `/institutional` | These are aliases, not independent operator workspaces. |
| Law enforcement | Unified workstation page exists | Existing workstation remains subject to Authority Data Plane readiness; UI presence is not operational certification. |
| Device owner | Existing personal dashboard | Detection Centre should be integrated into it, not a second account system. |
| Insurance | Institutional partner category did not include insurance before this checkpoint's federation change | Added `insurance` as a first-class partner category. Existing insurer integrations remain unconfigured until approved. |

## Baseline static audits executed

All commands below were executed against the extracted Phase 5 source tree on 2026-11-30. These are static source audits, not full runtime certification.

- Institutional static audit: **31/31 passed**.
- Platform workspace route audit: **5/5 passed**.
- Unverified prototype route audit: **31/31 passed**.
- Law-enforcement unified workstation audit: **17/17 passed**.
- Personal portal dashboard audit: exited 0; source audit checks passed.
- Device detection foundation audit: **10/10 passed**.

## Environment limitations

- Node.js available: `v22.16.0`.
- The archive does not include `node_modules`.
- No package installation or full semantic TypeScript/build/test execution was possible because external DNS/network access was unavailable.
- The extracted archive has no `.git` metadata. No branch, commit, remote state or push can be verified.
- No live telecom sandbox credentials, insurer agreements, agency credentials, field hardware or production federation infrastructure were present.

## Prioritized gaps

### P0 — Must precede operational APIs

1. Resolve a canonical participant identity mapping to existing institutional partners and individual device-owner accounts.
2. Define tenant membership and actor-to-participant authorization from verified authentication context.
3. Define capability grants with purpose, jurisdiction, validity, case/consent requirements and resource constraints.
4. Establish participant-owned resource identity and ownership proof.
5. Define signing-key lifecycle and trusted event verification.
6. Establish auditable federation event persistence and idempotent delivery.
7. Define privacy-minimized event schemas and retention rules.

### P1 — Federation operation

1. Participant-specific event endpoints and adapters.
2. Acknowledgement, retry and dead-letter processing.
3. Detection search session and assignment orchestration.
4. Event correlation with canonical Device and LostDeviceReport references.
5. Participant operational health and coverage records based only on actual evidence.

### P2 — Workspaces

1. Owner Detection Centre integrated into `/personal`.
2. Telecom operator workspace per InstitutionalPartner.
3. Insurance claims/detection workspace per approved insurer.
4. Law-enforcement detection workspace only after authority-side certification.
5. SIMTRACE Federation Console and aggregate oversight.

## Safe implementation boundary

This checkpoint implements a first federation data foundation and a fail-closed authorization policy service. It intentionally does not expose a public detection endpoint or mount institutional/authority routes. The missing actor-to-participant binding and signing-key infrastructure are security blockers for live intake; they must not be papered over with client-supplied participant IDs or mock scanner identities.
