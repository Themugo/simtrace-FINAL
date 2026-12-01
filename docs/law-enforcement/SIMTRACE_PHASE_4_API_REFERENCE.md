# Phase 4 API Reference

All routes are mounted under `/api/law-enforcement` and require persisted authentication plus an operational release middleware. The release middleware requires both `SIMTRACE_LAW_ENFORCEMENT_OPERATIONAL_RELEASE=true` and `getAdoptionStatus().operationalAccessEnabled=true`. The current adoption service always reports false, so these routes return HTTP 503.

- `POST /devices/lookup`
- `POST /cases`
- `GET /cases`
- `GET /cases/:caseId`
- `POST /cases/:caseId/assignments` (supervisory-only)
- `POST /cases/:caseId/notes`
- `POST /cases/:caseId/transitions`
- `GET /cases/:caseId/chronology`

Headers: `Authorization: Bearer ...`; mutating operations require `Idempotency-Key`. Case transitions also require `expectedVersion`.
