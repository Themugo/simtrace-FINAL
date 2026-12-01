# SimTrace E2E Application Workflow Restoration — Certification Status

## Baseline protection

This work starts from the INFRA-10 baseline. The canonical persistence foundation remains:

- PostgreSQL/Supabase as the system of record
- Redis for queues/cache/realtime
- object storage for evidence/media
- organization-scoped repositories
- RLS and security policy controls
- durable queues and DR controls
- audit integrity and production governance
- Mongo/Mongoose remains retired from active runtime
- Sentinel integration remains out of scope

## Completed in this sweep

### E2E-01 Core identity
- Registration
- Login (existing canonical Supabase flow retained)
- Session lookup
- Refresh
- Logout
- Password recovery/reset bridge
- Profile update
- Organization membership administration
- Role-aware authorization

### E2E-02 Device / IMEI
- Device registration
- Device listing/detail/delete
- Device statistics
- IMEI lookup
- IMEI status changes
- IMEI history
- Theft reporting
- Device-agent telemetry using organization-bound device keys
- Remote lock/unlock

### E2E-03 SIM / telecom
- SIM registration/listing
- SIM swap assignment lifecycle
- Telecom operators
- Telecom records/activity
- Location records
- Telecom overview/fraud/swap analytics

### E2E-04 Intelligence
- Entity lookup/search (existing canonical routes)
- Entity creation/relationships (existing canonical routes)
- Graph/timeline/risk (existing canonical routes)
- AI risk/anomaly/recommendation services
- Alert listing/read/review/triage/explanation
- Human review path
- AI chat and streaming compatibility endpoint

### E2E-05 Investigation
- Cases
- Investigations
- Evidence registration/detail
- Evidence versions
- Chain-of-custody events
- Reports

### E2E-06 Enterprise
- Organization context
- Organization members
- Membership role/status lifecycle
- Roles/permissions
- Subscription/plans/entitlements access
- Billing/device-limit compatibility
- Billing checkout state ledger
- Audit logs/statistics

### E2E-07 Operational
Existing INFRA-07/08/09/10 controls were preserved and regression-checked. Application compatibility was added for notifications, push subscriptions, partner, insurance, recovery, cross-border, DNA, blockchain, ads and admin configuration domains that do not yet have dedicated canonical tables.

These extension records are explicitly organization-scoped and stored in `workflow_records`; they are not allowed to reintroduce MongoDB or bypass the persistence boundary.

### E2E-08 Browser acceptance
A Playwright smoke suite is included for public and protected production routes. It must be executed in the real deployment environment with installed dependencies and a running frontend/backend.

## Static certification executed

- TypeScript/TSX transpilation: **249 files, 0 syntax diagnostics**
- Relative import integrity: **301 files checked, 0 missing imports**
- Frontend API contract inventory: **76 referenced API paths discovered**
- Required application API contracts: **34/34 present**
- INFRA-09 security regression: **PASS**
- INFRA-09 compliance validator: **PASS**
- INFRA-10 operations governance validator: **PASS**

## Live certification boundary

Live production/staging acceptance is intentionally not marked green from this environment. The following require the actual staging environment:

1. Node 22.x dependency installation
2. PostgreSQL/Supabase connection
3. migration application and checksum verification
4. Redis connection and worker execution
5. Supabase Auth users and sessions
6. real API/browser URL
7. RLS isolation test using separate organizations
8. backup/restore and DR drill
9. WebSocket connection test
10. Playwright execution on Chromium/Firefox/WebKit

The release gate must remain fail-closed until those tests pass.
