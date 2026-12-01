# Stage 1 — Authority Data Sovereignty Architecture

## Status
**Implemented as an isolation foundation and fail-closed deployment guard. Not production-certified.** The current law-enforcement Mongoose models still register on the default Mongoose connection. This checkpoint does not claim that their records have been migrated or that supplier-zero-access has been proven in a deployed authority environment.

## Security ownership
The law-enforcement authority owns institutional records, database administration, keys, evidence storage, backups, restore, retention and production access. SIMTRACE supplies application software and non-content technical services.

## Target planes

```mermaid
flowchart TB
  subgraph AUTH["Authority-controlled institutional environment"]
    UI["Institutional portal runtime"]
    API["Institutional API and domain services"]
    REPO["Authority repository adapters"]
    DB[("Authority MongoDB")]
    KMS["Authority KMS / HSM"]
    OBJ["Authority private evidence object storage"]
    AUD["Authority audit and backup archive"]
    UI --> API --> REPO --> DB
    API --> KMS
    API --> OBJ
    DB --> AUD
    OBJ --> AUD
  end
  subgraph SIM["SIMTRACE provider control plane"]
    DEP["Signed software deployment"]
    MON["Availability / latency / resource telemetry"]
    LIC["Licensing and entitlement"]
    SUP["Technical support using synthetic/redacted diagnostics"]
  end
  DEP --> UI
  UI -. "allowlisted non-content health signal only" .-> MON
  LIC --> DEP
```

The diagram is a target topology, not evidence of a deployed or tested production boundary.

## Current implementation boundary
- `authorityDataPlane.ts` creates a separate Mongoose connection using a dedicated authority URI, enforces TLS and verifies the expected database name.
- `providerBoundary.ts` rejects authority-only credentials in provider runtime and rejects `SIMTRACE_RUNTIME_PLANE=authority` until repository and route cutover is complete.
- `authorityCrypto.ts` defines a provider-neutral KMS interface and envelope format. The included in-memory provider is test-only.
- `authorityObjectStorage.ts` defines a private authority storage contract and fails closed when no authority adapter is injected.
- `server.ts` invokes the runtime-plane guard before connecting to the default application database.
- Existing officer, governance and investigation model modules remain on the default Mongoose connection. They have not yet been rebound to `authorityDataPlane.ts`.
- Existing evidence custody service still interacts with current evidence models and existing notification outbox. It has not yet been migrated into an authority-only runtime.

## Why authority runtime remains blocked
The current server mounts broad SIMTRACE routes and multiple services use `mongoose.connection` directly. Simply adding another connection would not move model reads/writes or prevent route exposure. The safe next step is a model/repository migration plus an authority-only route composition and authority-owned auth/runtime. The guard intentionally prevents an authority deployment from being represented as ready before that work is complete.

## Data-plane separation requirements
1. Dedicated authority database, database users and network.
2. Dedicated authority KMS/HSM keys; no provider key copy or emergency decrypt.
3. Dedicated authority evidence bucket/container and backup destination.
4. Authority-only identity and authentication configuration.
5. Institutional jobs execute only inside authority runtime.
6. Provider plane receives only allowlisted non-content operational events.
7. Authority owns deployment approval, production access, retention and restore.
8. No authority record payloads in provider logs, traces, metrics, queues or support diagnostics.

## Cross-boundary signal contract
Allowed fields: random event ID, allowlisted event type, UTC timestamp, deployment ID, software version, random correlation ID, and non-sensitive numeric/boolean operational attributes. Semantic identifiers, names, case references, device identifiers, evidence filenames, locations, tokens and record payloads are prohibited.

## Migration principle
No production export or cutover is performed by this checkpoint. A migration manifest is generated from source model inventory. Production migration requires authority infrastructure, explicit written approval, approved transfer channel, encryption key provisioning, count/reference/digest reconciliation and a rehearsed rollback. Source data must remain intact until the authority accepts cutover.

## Deployment modes
- `provider` (default): provider runtime; rejects authority-only configuration.
- `legacy`: temporary compatibility mode for existing development/testing; must not be used to claim provider-zero-access.
- `authority`: intentionally refused at startup until all institutional model repositories and route composition are cut over and tested.

## Remaining implementation blockers
- Rebind existing institutional model schemas to the authority connection and remove direct default-connection reads from their service dependency graph.
- Separate canonical Device/incident references from authority records through an approved minimal-data integration contract. Do not duplicate the Device registry.
- Move evidence binary storage to authority-controlled object storage and update custody service.
- Move institutional queues, notifications and audit into authority runtime.
- Separate auth/session and route composition.
- Implement infrastructure network policy and authority KMS/S3 adapters.
- Execute database, network, KMS, storage, backup and recovery tests in authority infrastructure.
