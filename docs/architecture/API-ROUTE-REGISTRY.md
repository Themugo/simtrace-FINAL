# SIMTRACE API Route Registry

Source of truth: `backend/src/routes/index.ts` and the modular route modules it mounts (health, auth, live, intelligence, AI, devices, recovery, location, notifications, family safety and institutional governance). Paths below are active declarations in the current Express runtime, not claims that every handler is functionally complete.

## Active mounted endpoints

| Method | Mounted path | Controller/action | Authentication / authorization | Main model/service dependencies | Frontend consumer found | Test coverage |
|---|---|---|---|---|---|---|
| GET | `/api/health` | `health.controller.getHealthStatus` | Public readiness endpoint | Mongoose connection state | `lib/mobile/offlineCache.ts` | Readiness response test added; not executed |
| POST | `/api/auth/login` | `AuthController.login` | Public + auth rate limit + brute-force middleware | None; deliberately fails closed with 503 | `lib/api.ts` | Fail-closed test added; not executed |
| GET | `/api/auth/me` | `AuthController.me` | Bearer JWT | JWT claims only; no persisted user/session lookup | `lib/api.ts` | No direct handler test; auth middleware test gaps remain |
| GET | `/api/live/status` | `LiveOperationsController.getStatus` | Bearer JWT + `super_admin` | Socket connection stats, Mongo connection state, process-local Redis placeholder | No literal consumer found | Authorization middleware test added; not executed |
| GET | `/api/live/events` | `LiveOperationsController.getEvents` | Bearer JWT + `super_admin` | In-memory WebSocket event buffer | No literal consumer found | Authorization middleware test added; not executed |
| GET | `/api/live/connections` | `LiveOperationsController.getConnections` | Bearer JWT + `super_admin` | In-memory active socket map | No literal consumer found | Authorization middleware test added; not executed |
| GET | `/api/intelligence/search` | `IntelligenceController.search` | Bearer JWT + `super_admin` | `EntityModel` | No literal consumer found | Authorization middleware test added; not executed |
| GET | `/api/intelligence/entity/:id/timeline` | `IntelligenceController.getTimeline` | Bearer JWT + `super_admin` | `IntelligenceGraphService` and modular intelligence models | No literal consumer found | No handler test found in active suite |
| GET | `/api/intelligence/graph/:entityId` | `IntelligenceController.getGraphVisualization` | Bearer JWT + `super_admin` | `IntelligenceGraphService`, `EntityModel`, `RelationshipModel` | No literal consumer found | No handler test found in active suite |
| GET | `/api/intelligence/risk/:entityId` | `IntelligenceController.calculateRisk` | Bearer JWT + `super_admin` | `IntelligenceGraphService` | No literal consumer found | No handler test found in active suite |
| POST | `/api/intelligence/entity` | `IntelligenceController.createEntity` | Bearer JWT + `super_admin` | `IntelligenceGraphService`, `EntityModel` | No literal consumer found | No handler test found in active suite |
| POST | `/api/intelligence/relationship` | `IntelligenceController.createRelationship` | Bearer JWT + `super_admin` | `IntelligenceGraphService`, `RelationshipModel` | No literal consumer found | No handler test found in active suite |
| GET | `/api/ai/risk/:entityId` | Retired (410) | Bearer JWT | Legacy global AI risk queries retired; use governed AI intelligence routes | No supported consumer | Static retirement check |
| GET | `/api/ai/alerts` | Retired (410) | Bearer JWT | Legacy unscoped AI endpoints retired | No supported consumer | Static retirement check |
| GET | `/api/ai/recommendations` | Retired (410) | Bearer JWT | Legacy unscoped recommendation query retired | No supported consumer | Static retirement check |
| POST | `/api/ai/alerts/:id/review` | Retired (410) | Bearer JWT | Legacy alert review retired; use immutable AI execution review decisions | No supported consumer | Static retirement check |

## Mount structure

- `/api` → health router
- `/api/auth` → authentication router
- `/api/live` → live operations router
- `/api/intelligence` → intelligence router
- `/api/ai` → retired legacy AI compatibility router (410)
- `/api/ai-intelligence` → governed AI analysis and human-review router
- `/api/devices` → device router
- `/api/recovery` → recovery router
- `/api/location` → location router
- `/api` → notification router
- `/api/family-safety` → family safety router
- `/api/institutional` → institutional governance and integration router

The legacy intelligence graph/search routes remain super-admin-only pending their tenant-scope migration. Legacy `/api/ai` endpoints now return 410 because their global queries are not safe for governed analysis. The new `/api/ai-intelligence` router uses authenticated execution records, source-specific consent/ownership or organisation scoping, validation and maker-checker review.

## Legacy endpoints

The 77 legacy modules and their 992 local route declarations are recorded in `../audit/LEGACY-ROUTE-RECONCILIATION.md` and `../audit/legacy-route-declarations.csv`. Their module-local paths do not include a verified production base path because the current modular server does not mount them.

**Important:** direct unit tests that mount a legacy router in an isolated Express test app do not prove that the same router is reachable in production.

## Frontend consumers

See `../audit/FRONTEND-API-CONSUMER-RECONCILIATION.md` for the static scan of 95 unique frontend API path literals and the smaller central `lib/api.ts` endpoint set. Only `/api/auth/login`, `/api/auth/me`, and `/api/health` match exact active declarations in that scan.


## Institutional and family-safety routes (current extension)

The current route registry also mounts the family-safety and institutional modules. These are active modular routers; their implementation status and release blockers are recorded in the Phase 6–7 and Institutional/Telecom audit reports.

| Mount | Router | Purpose | Key controls |
|---|---|---|---|
| `/api/family-safety` | `backend/src/routes/family-safety.routes.ts` | Family membership, invitations, directional consent, check-ins, safeguarding and family access audit | Authenticated persisted account; subject/guardian consent checks; consent expiry and revocation |
| `/api/institutional` | `backend/src/routes/institutional.routes.ts` | Institution registration, verification, staff, evidence, agreements, scopes, legal authority, access requests, disclosure, privacy cases, incidents and provider onboarding | Authenticated persisted account; admin/super-admin governance; central agreement/scope/consent/legal checks; execution-time reauthorization; fail-closed provider callbacks |

Institutional route groups include:
- `GET /scopes`, `GET /dashboard`.
- `/partners` registration, list, detail, staff, evidence and agreements.
- `/admin/partners` verification and operational status review.
- `/admin/agreements` lifecycle transitions and scope grants.
- `/authorizations`, `/legal-authorities`, and `/requests` for subject consent, legal authority and institutional requests.
- `/admin/requests` review, execution and emergency post-event review.
- `/privacy/requests`, `/admin/compliance/cases`, and `/admin/security/incidents` for data-subject and incident workflows.
- `/providers` and `/admin/providers` for provider catalogue, onboarding and production approval gates.
- `/audit` for institutional audit events.

The provider webhook endpoint intentionally returns a non-success response until a provider-specific signature verifier is implemented and certified. No generic provider adapter is active.

The legacy `/partners` and `/telecom-portal` frontend URLs are compatibility aliases to the canonical `/institutional` portal. Their former local/mock registration flow is retired to prevent duplicate institutional records and misleading partner onboarding. Legacy route modules not mounted by `backend/src/routes/index.ts` are not treated as live API capabilities.


## Governed AI intelligence routes (Phase AI)

| Method | Mounted path | Controller/action | Authentication / authorization | Purpose |
|---|---|---|---|---|
| GET | `/api/ai-intelligence/governance` | `AIIntelligenceController.governance` | Bearer JWT + `MANAGE_INTELLIGENCE` | Read-only provider and policy posture |
| GET | `/api/ai-intelligence/capabilities` | `AIIntelligenceController.capabilities` | Bearer JWT | Capability catalogue; external provider transfer explicitly disabled |
| GET | `/api/ai-intelligence/overview` | `AIIntelligenceController.overview` | Bearer JWT; requester or organisation scope | Live metrics and recent persisted executions |
| GET | `/api/ai-intelligence/analyses` | `AIIntelligenceController.list` | Bearer JWT; requester or organisation scope | Recent analysis records |
| POST | `/api/ai-intelligence/analyses` | `AIIntelligenceController.create` | Bearer JWT; capability-specific ownership, consent, membership and/or intelligence permission checks | Create source-backed deterministic analysis; validation and review state persisted |
| GET | `/api/ai-intelligence/analyses/:id/reviews` | `AIIntelligenceController.reviewHistory` | Bearer JWT; same scope as execution | Append-only human review history and output hash |
| GET | `/api/ai-intelligence/analyses/:id` | `AIIntelligenceController.get` | Bearer JWT; requester or organisation scope | Retrieve explanation and source references |
| GET | `/api/ai-intelligence/reviews` | `AIIntelligenceController.reviewQueue` | Bearer JWT + organisation context + `MANAGE_INTELLIGENCE` | Pending independent review queue |
| POST | `/api/ai-intelligence/reviews/:id/decision` | `AIIntelligenceController.review` | Bearer JWT + organisation context + `MANAGE_INTELLIGENCE`; requester/reviewer separation | Immutable human decision with output hash and audit event |

The active release uses the deterministic SIMTRACE rules engine. No external generative provider is active. Location analysis reads consent-scoped metadata only and never decrypts coordinates; evidence analysis reads metadata only and never opens original files. The capability catalogue does not imply a telecom data integration.
