# Retired: legacy community, recovery-network and "network effects" modules (2026-12-01)

These modules were never mounted by `backend/src/app.ts`, but they remained in the active source
tree. Retired by the recovery-network programme (workstream G); kept here for provenance only.

| Module | Why retired | Canonical replacement |
|--------|-------------|------------------------|
| `routes/community.ts` | Public sightings list exposing raw IMEIs and free-text locations; public IMEI aggregation | Private, case-linked `recovery_sightings` (owner sees approximate area only) via `/api/recovery-network/cases/:caseId/sightings` |
| `routes/recovery.ts` | "Recovery cases" created from a raw IMEI with fee/reward and agent workflow; no verified-owner check | `LostDeviceReport` workflow, `/api/recovery/reports` (verified owner, one active case per device, transactional activation, legal hold) |
| `routes/networkEffects.ts`, `services/networkEffects/*` | In-memory crowd tracking, bounties, drone dispatch, social-graph analysis and insurance claims with no persistence, consent or authority checks; unsupported "autonomous network" claims | Recovery network (`/api/recovery-network/*`) with opt-in scanners, signed observations and server-side matching; institutional integrations stay gated (`docs/recovery-network/INSTITUTIONAL-READINESS.md`) |
| `__tests__/recovery.test.ts` | Tested the retired `routes/recovery.ts` | `__tests__/recovery.routes.test.ts`, `__tests__/recovery-network/*`, `__tests__/recovery-network/legacy-retirement.test.ts` |

Data that older databases may hold in `sightings` / `recoverycases` is archived (hash-only, with
provenance) by migration 0004 — see `docs/recovery-network/MIGRATIONS.md`. Do not re-mount.
