# Final production gap register

| ID | Severity | Finding | Current evidence/status | Required closure |
|---|---|---|---|---|
| LAUNCH-001 | P0 | Runtime mismatch | BLOCKED: host Node 22.16.0; project engines Node 20.x | Run all gates on Node 20.x |
| LAUNCH-002 | P0 | Root lockfile does not fully declare manifest dependencies | OPEN: manifest/lock dependency sets differ | Reconcile via npm on supported runtime and commit regenerated lock |
| LAUNCH-003 | P0 | Clean dependency installation | BLOCKED: install attempt interrupted by host execution limit; no successful npm ci | Successful clean npm ci with logs |
| LAUNCH-004 | P0 | Semantic typechecks and production builds | BLOCKED/FAILED: root typecheck cannot resolve React; backend/mobile not verified | Install dependencies and pass semantic checks/builds |
| LAUNCH-005 | P0 | Production container build and runtime | BLOCKED: Docker CLI permission denied | Build, scan and smoke-test on Docker-capable runner |
| LAUNCH-006 | P0 | Authentication/session/device journeys | NOT RUNTIME VERIFIED | Authenticated API + browser integration tests against staging DB |
| LAUNCH-007 | P0 | Historical secret rotation | NOT TESTED | Rotate provider secrets; inspect Git history and secret managers |
| LAUNCH-008 | P0 | DB migration, tenant isolation and transaction behavior | NOT TESTED | Replica-set/Postgres staging migrations and cross-tenant negative tests |
| LAUNCH-009 | P1 | Redis/BullMQ durability and shared rate limiting | OPEN / runtime not verified | Real Redis multi-replica tests, restart/retry/replay evidence |
| LAUNCH-010 | P1 | Private evidence storage and malware scanning | PROVIDER BLOCKED | Configure approved private storage/scanner and access-control tests |
| LAUNCH-011 | P1 | Monitoring, Sentry and actionable alert delivery | NOT TESTED | Real telemetry, dashboards, test alerts and delivery receipts |
| LAUNCH-012 | P1 | Backup and disaster recovery | NOT TESTED | Real encrypted backups, isolated restore and measured RPO/RTO |
| LAUNCH-013 | P1 | DAST and independent penetration test | EXTERNAL PENDING | Independent assessor report and retest evidence |
| LAUNCH-014 | P1 | Performance/load/soak certification | NOT TESTED | k6 results from approved staging |
| LAUNCH-015 | P1 | Web E2E/browser certification | NOT TESTED | Playwright journeys and responsive viewport evidence |
| LAUNCH-016 | P1 | Mobile production builds and real-device tests | NOT TESTED | Android/iOS build and device evidence; document unavailable toolchains |
| LAUNCH-017 | P1 | Privacy/legal and child-data approvals | EXTERNAL PENDING | DPIA/legal review, notices, consent and guardian safeguards sign-off |
| LAUNCH-018 | P1 | Provider onboarding and external service delivery | NOT TESTED / provider dependent | Signed sandbox callbacks, email/SMS/push delivery and reconciliation evidence |
| LAUNCH-019 | P1 | Git provenance / immutable release identifier | BLOCKED: ZIP has no `.git` | Build release from controlled Git commit and record tag |
| LAUNCH-020 | P2 | Legacy route/API authorization reconciliation | OPEN in previous defect register | Review all legacy declarations and prove role/tenant enforcement |
