# Sentinel + SimTrace Unified Platform Foundation

## Objective

Create one enterprise product platform while preserving clear module boundaries:

- **Sentinel** remains the case/investigation/evidence governance system.
- **SimTrace** remains the device/SIM/telecom/network intelligence engine.
- A thin **Platform Integration Layer** provides shared identity, organization context, entitlements, navigation and controlled intelligence-to-case references.

This phase does **not** connect to Sentinel's production database, SimTrace's future PostgreSQL/Supabase schema, or external telecom systems.

## Integration rule

Do not merge domain tables or domain services simply because the products appear in one UI. Each domain remains independently testable and deployable. Cross-product interaction occurs through explicit contracts.

## Future integration boundary

`Sentinel Case -> Integration Adapter -> SimTrace Intelligence Reference`

The first integration primitive is a reference, not a copy of the intelligence record. A future adapter can resolve the reference, enforce organization authorization, and record the provenance of the relationship.

## Shared platform services

1. Identity and organization context
2. RBAC / policy enforcement
3. Module entitlements
4. Audit and provenance
5. Notifications
6. Billing/subscription lifecycle
7. API gateway and webhooks
8. Storage/evidence references
9. Observability
10. Feature/module navigation

## Commercialization model

### Platform Core
- Platform Administration
- Sentinel Core

### Sentinel modules
- Sentinel Investigations
- Sentinel Evidence

### SimTrace modules
- SimTrace Device Intelligence
- SimTrace SIM & Telecom Intelligence
- SimTrace Network Intelligence
- SimTrace Field Operations

### Cross-platform modules
- Unified Intelligence Analytics
- Developer Platform

Commercial access is represented by entitlement keys. The current implementation is deliberately configuration-backed. PostgreSQL/Supabase becomes the authoritative entitlement store later.

## Guardrails

- No covert interception.
- No SIM cloning.
- No unauthorized subscriber tracking.
- No mass-surveillance workflow.
- No cross-organization data access.
- No automatic transfer of raw SimTrace intelligence into Sentinel evidence.
- Every future cross-module reference must carry organization, actor, purpose and provenance context.

## SQL-later rule

Do not create migration tables solely to satisfy this foundation. The TypeScript interfaces are the contract. Once the final PostgreSQL schema is approved, add migrations and replace `ConfigurationEntitlementProvider` with a repository-backed implementation.
