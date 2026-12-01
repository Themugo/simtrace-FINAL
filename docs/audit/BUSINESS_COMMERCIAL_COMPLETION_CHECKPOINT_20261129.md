# Business Commercial Completion — Source Checkpoint

Foundation: `SIMTRACE-BUSINESS-DEVICE-INTELLIGENCE-IMPLEMENTATION-20261129.zip`
Foundation SHA-256: `5074ad1ff2de94dc53d16c0c80df46023116970f54cf6bf8e4f31b4f60f8a990`

## Implemented in source
1. Mongo/PostgreSQL organization identity mapping model and Super Admin mapping endpoints.
2. Existing PostgreSQL subscription/plan/entitlement lookup.
3. Centralized business entitlement resolver with fail-closed mapping/subscription/feature checks.
4. PostgreSQL idempotent usage ledger and transaction advisory lock.
5. Verification usage enforcement and report generation usage enforcement.
6. Canonical institutional branch model and branch lifecycle APIs.
7. Branch IDs on institutional memberships and branch-scoped inspection/report/case reads.
8. Server-generated SIMTRACE-branded PDF using PDFKit.
9. Private local report storage with random storage keys, SHA-256, organization-scoped artifact metadata and authenticated download.
10. Provider-neutral external verification interface and registry.
11. Existing notification outbox, channel delivery records, provider adapters, push receipts and authenticated acknowledgement audited and documented; no new duplicate notification engine created.
12. Mongo index migration extended for new models.
13. Additive PostgreSQL migration for commercial usage ledger and adjustments.
14. Six audit/architecture documents.

## Explicitly not completed or not verified
- No live external provider adapter: no contract/credentials/sandbox provided.
- No live SMS/email/push delivery verification.
- No provider webhook signature validation for a new provider.
- No branch staff assignment UI, full branch management screens or comprehensive branch RBAC workflow.
- No cloud object storage; PDF storage is private local filesystem and requires persistent encrypted volume.
- No retention/expiry worker for PDF artifacts.
- No subscription plan entitlement rows seeded. Super Admin must configure existing plan features/quantities; no pricing or limits invented.
- No automatic organization reconciliation or identity matching.
- No live database migration execution.
- No full TypeScript typecheck, production build, integration/browser E2E or concurrency test; dependency installation/database services unavailable in this run.

## Deployment
1. Back up MongoDB and PostgreSQL.
2. Apply `supabase/migrations/20261129010000_business_commercial_completion.sql` using the established Supabase migration process.
3. Run `cd backend && npm run migrate:business-inspection`.
4. Install backend dependencies from reconciled lockfiles (`pdfkit` and `@types/pdfkit` were added to package.json; lockfile regeneration remains required).
5. Configure `BUSINESS_REPORT_STORAGE_DIR` to private persistent encrypted storage.
6. Create explicit `commercial_plan_entitlements` for the actual approved business plan features and limits.
7. Establish each mapping through Super Admin only after documentary verification.
8. Run backend, database, browser, provider and notification sandbox tests.

Release classification: **PARTIAL — implementation checkpoint; not production-certified.**
