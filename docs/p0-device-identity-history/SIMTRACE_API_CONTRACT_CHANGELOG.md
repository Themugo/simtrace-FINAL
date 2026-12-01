# API Contract Changelog

All routes require bearer authentication, persisted account session and active repair-centre membership unless platform admin authorization is explicitly required. Organization is selected using `X-SimTrace-Organization-Id`; membership and branch access are verified server-side.

| Method | Path | Permission / behavior |
|---|---|---|
| POST | `/api/repairer/identifier-observations` | `repair.jobs.create`; typed observation, HMAC, provenance, idempotency; masked response |
| POST | `/api/repairer/identifier-observations/:id/review` | Platform admin/super-admin only; explicit link/unresolved/rejected decision; no automatic merge |
| GET | `/api/repairer/devices/:deviceId/history` | `repair.jobs.read`; organization/branch-scoped repairer projection; paginated and incomplete coverage disclosed |
| POST | `/api/repairer/inspections/:id/warning-presented` | `repair.jobs.update`; creates staff-specific presentation record |
| POST | `/api/repairer/inspections/:id/acknowledgments` | `repair.jobs.update`; requires presentation record; idempotent and attributable |
| POST | `/api/repairer/inspections/:id/receipt` | `repair.jobs.read`; private durable receipt and integrity digest |
| GET | `/api/repairer/receipts/:id` | `repair.jobs.read`; org/branch authorization, access audit and digest verification |
| POST | `/api/repairer/repair-jobs/:jobId/evidence/:evidenceId/link` | `repair.jobs.update`; same canonical Device and authenticated submitter required |

Repair intake schema accepts `imei`, `imei2`, `eid`, `meid`, `serialNumber` and `captureMethod`. Existing business inspection routes are extended to preserve `incidentSnapshot` and `sourceCoverage` on verification. Error states include invalid identifier, unresolved identity, identity conflict, missing presentation, cross-branch access and unavailable receipt.
