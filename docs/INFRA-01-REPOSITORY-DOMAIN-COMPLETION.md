# INFRA-01 — Canonical Repository / Domain Layer

Status: **implemented foundation; runtime acceptance still requires Node 22 and live staging infrastructure**.

## Scope

This phase establishes the standalone SimTrace persistence boundary. It does **not** integrate Sentinel and does not expand the public API surface.

## Canonical domains

Organization/tenancy, users/memberships, roles/permissions, cases/case members, investigations, evidence/versions/custody, devices/SIMs/assignments, telecom operators/records, locations/observations, intelligence entities/relationships/events, risk/anomalies/recommendations/AI logs, alerts/reviews, reports/templates, subscriptions/entitlements, audit, notifications, system events and user presence.

## Deliverables

- `backend/src/domain/types.ts`: persistence-independent domain primitives.
- `backend/src/repositories/contracts/canonical.ts`: repository contracts.
- `backend/src/repositories/domains/*`: domain-specific PostgreSQL repositories.
- `backend/src/repositories/registry.ts`: single dependency registry for application services.
- `backend/src/repositories/transaction.ts`: transaction boundary for atomic domain operations.
- `backend/src/repositories/README.md`: repository rules.
- Existing `PostgresRepository` remains as a compatibility facade for current services while consumers are progressively migrated to the domain registry.

## Boundary rules

1. Application code supplies authenticated organization context; repositories never accept arbitrary cross-tenant organization selection from untrusted clients.
2. SQL is parameterized.
3. PostgreSQL is the canonical runtime persistence layer.
4. Evidence repositories persist metadata/hashes/object references, not evidence binaries.
5. MongoDB remains outside the runtime boundary and is permitted only by migration tooling.
6. Repository methods own database details; services operate on domain concepts.
7. Multi-write workflows use `withTransaction`.

## Validation performed

- Repository/domain TypeScript syntax transpilation: **23 files, 0 syntax errors**.
- Active `backend/src` Mongoose search: **0 matches** (excluding archived legacy areas).
- This phase has **not** been presented as a live PostgreSQL/Supabase acceptance test.

## Next phase

INFRA-02 should migrate services/controllers/jobs/websocket handlers from the compatibility `PostgresRepository` facade to the domain repository registry, while preserving API behavior. Only after that should the public API be expanded.
