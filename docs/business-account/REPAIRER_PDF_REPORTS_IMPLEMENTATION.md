# Repairer PDF reports

**Status: IMPLEMENTED IN SOURCE; runtime unverified.** Added `POST /api/repairer/repair-jobs/:jobId/reports` and `GET /api/repairer/reports/:reportId/download`. PDFs are generated server-side from persisted scoped RepairJob records, stored under private business report storage with restrictive permissions and path confinement, and tracked by `RepairerReportArtifact` with SHA-256. Downloads re-check organization and branch scope and are audited. The existing business index migration registers the model. No browser or storage deployment test was run.
