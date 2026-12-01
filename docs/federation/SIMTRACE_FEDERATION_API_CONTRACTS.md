# SIMTRACE Federation API Contracts — Initial Design

No live HTTP routes are exposed by this initial model/service checkpoint. The following contracts are design targets, not claims of deployed endpoints.

## Participant resource lifecycle

- `POST /api/federation/participants` — request participation; server derives actor identity and organization membership from authenticated context. Never accept arbitrary owner/organization IDs as proof.
- `GET /api/federation/participants/me` — return only the caller's verified participant context.
- `POST /api/federation/resources` — register a participant-owned detection resource.
- `PATCH /api/federation/resources/:resourceRef` — update only resources owned by the caller's participant.
- `POST /api/federation/resources/:resourceRef/credentials/rotate` — privileged, audited credential lifecycle operation.

## Capability grants

- `POST /api/federation/grants` — governance-controlled grant request/approval workflow.
- `GET /api/federation/grants` — participant-scoped grants; governance views expose metadata only.
- `POST /api/federation/grants/:grantRef/revoke` — immediate revocation with audit event.

## Event exchange

- `POST /api/federation/events` — signed, authenticated, idempotent event intake; source participant is derived from credential, not request body.
- `GET /api/federation/deliveries/:eventRef` — participant-scoped delivery status.
- `POST /api/federation/events/:eventRef/acknowledgements` — target participant acknowledgement.

## Search coordination

- `POST /api/federation/searches` — create search only after owner/case and legal/consent authorization checks.
- `POST /api/federation/searches/:searchRef/assignments/:assignmentRef/respond` — participant accepts/rejects its own assignment.
- `GET /api/federation/searches/:searchRef` — return only purpose-authorized, minimized information.

All contracts require authentication, participant membership resolution, active capability grant, purpose/jurisdiction checks, schema validation, idempotency, audit and rate limits. Law-enforcement operations must use a separately certified Authority Data Plane bridge rather than mounting authority routes into provider API.
