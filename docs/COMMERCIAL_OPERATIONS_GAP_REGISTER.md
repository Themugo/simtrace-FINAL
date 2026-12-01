# Commercial Operations — gap register

| Area | Existing foundation | Implemented in this phase | Remaining release gate |
|---|---|---|---|
| Identity / organizations | Canonical users, organizations, memberships | Reused; no duplicate directory | Confirm UUID mapping and deploy-time role bootstrap |
| Platform governance | Existing admin and role models | Persisted platform-role grants; Super Admin-only global overview; inactive-by-default plan creation; independent activation | Full role lifecycle UI, MFA step-up, session invalidation and support access workflow |
| Customer management | Canonical organizations and memberships | Super Admin organization directory | Individual/family/institution detail and lifecycle action workflows |
| Plans | Canonical `subscription_plans` | Currency, intervals, target types, trial and entitlement migration; catalogue API; unified module entitlement provider reads persisted licenses and dependency closure | Plan editor, version history, entitlement editor and governed price revisions; verify every resource API keeps its own access checks |
| Subscriptions | Canonical organization subscription table | Read API, free-plan activation, subscription event ledger | Recurring billing scheduler, trial conversion, cancellation, grace/dunning, proration and approved paid plan transitions |
| Billing | Workflow invoice references existed | Persistent invoices/lines, customer billing profile, tenant-scoped reads, issue workflow | Credit-note API, PDF generation, tax determination and electronic invoicing |
| Payments | Legacy provider code exists but is not mounted in active modular router | Provider-independent payment attempt/event schema; idempotent sandbox attempt only | Provider adapters, signature verification, callback processor, refund execution and reversal handling |
| Reconciliation | No verified settlement import identified | Run/exception schema and scoped exception read | Provider statement import, matching engine, exception assignment/resolution UI |
| Finance reporting | Legacy dashboard used hard-coded/sample values | Canonical counts and ledger sums in Super Admin dashboard | Revenue recognition, MRR/ARR, churn, tax, fees and finance-reviewed definitions |
| Promotions | No verified active commercial campaign engine | Persistent schema | Eligibility, redemption, anti-stacking, maker-checker and customer UI |
| Notifications | Existing durable notification delivery | Schema/API hooks ready for commercial event integration | Event producers/templates and delivery integration tests |
| Security | Existing auth, org middleware, audit and RLS foundation | Persisted role checks, tenant scoping, append-only ledgers and invoice immutability | Full adversarial DB/RLS and browser certification |
| Browser / mobile | Existing responsive application | Responsive commercial and pricing pages | Playwright journeys and 320/360/390/430 px device certification |


## Commercial Runtime Restoration phase — implementation checkpoint

| Area | New work delivered in source | Verification | Remaining release gate |
|---|---|---|---|
| Runtime migration | Additive migration for plan-version snapshots, support-access approvals, webhook inbox, settlement evidence, dunning schedule records and credit-note approvals | Static migration contract audit only | Apply on disposable PostgreSQL; verify constraints, RLS and rollback |
| Recurring billing | One-shot renewal invoice sweep; per-subscription/period idempotency; approved tax-rule gate; overdue status transition; support-grant expiry | TypeScript syntax transpilation and static audit | Run against PostgreSQL with seeded subscriptions; verify concurrent invocations and scheduler operations |
| Reconciliation | Tenant-scoped settlement statement import; exact integer minor-unit matching; amount/currency/status mismatch exceptions; immutable source evidence | Static route/migration audit | API integration tests and provider statement fixtures; validate actual provider reference semantics |
| Credit notes | Customer/finance request and independent approval; invoice locking and reserved-credit checks; append-only credit-note issuance | Static route audit | PostgreSQL concurrency test, PDF/e-invoicing output and finance sign-off |
| Support access | Support request, organization owner/admin approval, revocation, expiry and limited read-only commercial billing summary | Static route audit | Authenticated browser tests, notification/customer visibility, audit and RLS verification |
| Provider callbacks | Immutable webhook inbox schema with separate source-evidence and processing-state fields | Schema static audit | Provider-specific verifier, raw-body handling, callback route, sandbox credentials and replay tests |
| Plan versioning | Immutable plan version snapshot schema | Schema static audit | Plan editor, approval/publish APIs, price-change migration and UI |
| Dunning | Idempotent dunning-attempt schema and approved policy foundation | Schema static audit | Retry/reminder worker, customer notification templates and verified payment recovery |
| Promotions | Existing schema retained | No new runtime implementation | Admin APIs, redemption engine, anti-stacking and customer checkout integration |
| Invoice PDFs | Existing invoice records retained | Not implemented in this checkpoint | PDF renderer, secure file storage, authenticated download and browser tests |
| Refund execution | Existing request and maker-checker approval retained | Provider execution not implemented | Provider adapter, verified provider refund status, callback and reconciliation |
| Reversals | Original payment facts remain protected | Not implemented in this checkpoint | Provider-specific reversal handling and append-only reversal ledger |
| Revenue recognition | Existing revenue-entry schema retained | No accounting workflow executed | Recognition policy, approval/posting lifecycle and finance review |
| Browser/mobile | Existing pages preserved | Browser journeys not run | Playwright desktop and 320/360/390/430 px mobile tests |
| Runtime and database | Source and static contracts inspected | No database or service startup available | Clean dependency install, PostgreSQL, MongoDB, Redis and full end-to-end execution |

## Web/mobile commercial integration checkpoint — 2026-11-28

| Requirement | Status | Evidence / remaining work |
|---|---|---|
| Web customer billing reads canonical subscription and invoice APIs | Implemented; static verified | `app/profile/page.tsx`; live backend/browser run remains outstanding |
| Web commercial administration uses persisted role checks and canonical API | Implemented; static verified | `app/admin/commercial/page.tsx`; live backend/browser run remains outstanding |
| Mobile billing API client | Implemented; static verified | `mobile/src/api/commercial.ts`; authenticated runtime test outstanding |
| Mobile billing screen and navigation | Implemented; static verified | `mobile/src/screens/billing/BillingScreen.tsx`, `mobile/App.tsx` |
| Mobile sandbox checkout | Implemented; static verified | Sandbox-only endpoint; no real charge or entitlement activation |
| Mobile financial offline safety | Implemented; static verified | Sensitive financial/auth endpoints excluded from stale cache and automatic offline replay |
| Expo application entry | Corrected; static verified | `mobile/package.json` now loads `App.tsx`; native build still outstanding |
| Mobile API local default | Corrected | Local development default now uses backend port 4000; staging/production URLs must be configured |
| Full native Android/iOS build and device tests | Blocked by environment | Requires dependencies, SDKs, device/simulator and signing credentials |
| Full web browser and cross-platform E2E | Not verified | Requires restored dependencies and running backend/database |
| Provider signed callbacks, refunds, reversals | Not implemented / externally blocked | Provider contracts, credentials, verifier implementations and sandbox evidence required |
| Promotions, PDF documents, complete dunning and finance reporting | Outstanding | See `WEB_MOBILE_COMMERCIAL_INTEGRATION_REPORT.md` |

Static checks must not be interpreted as production runtime certification. Live payments remain disabled.


## End-to-end mobile, notification and commercial worker checkpoint — 2026-11-28

New source work after the web/mobile checkpoint:
- Durable commercial worker is started and stopped with the backend server; it polls document delivery, dunning, renewal invoice generation and due plan-version publication.
- Financial document delivery treats an interrupted SMTP send as `delivery_unknown`; it will not silently resend. Super Admin can inspect delivery history and explicitly authorize a retry, with duplicate-email warning for unknown outcomes.
- Customer mobile billing now includes M-Pesa/card/sandbox selection, provider status refresh, credit-note listing and private invoice/credit-note PDF share flows. Live provider initiation remains blocked by backend approvals and `COMMERCIAL_LIVE_PAYMENTS_ENABLED`.
- Expo push ticket IDs are persisted and provider receipts are polled. Receipt success is recorded as provider acceptance, not handset delivery. Invalid device tokens are disabled.
- Mobile navigation now registers existing family safety, device, lost-device, location, evidence, institutional, AI, billing and notification screens. Notification tap routing is wired.
- Sensitive mobile endpoints are excluded from stale offline cache and automatic write replay. Evidence remains quarantined when malware scanning is unavailable.
- Static audit assertions were corrected to reflect current multi-provider but backend-gated checkout.

Verification: 134 static contract checks pass; syntax transpilation passed for 48 recently modified TS/TSX files. Full runtime certification remains blocked by missing project dependencies, databases, Docker/SDKs and external provider/device prerequisites. See `SIMTRACE_END_TO_END_IMPLEMENTATION_CHECKPOINT_20261128.md`.

Still outstanding:
- Real provider merchant onboarding, signed sandbox callback/refund/reversal/reconciliation evidence, production webhook verification, and provider/finance approvals.
- Clean PostgreSQL migration application, RLS tenant-isolation/concurrency/rollback tests, and MongoDB migration tests.
- Full typecheck, all unit/integration suites, production builds, Playwright browser journeys and mobile device tests.
- Native Android/iOS build/signing and push receipt/device validation.
- Full authenticated mobile E2E for all family/device/location/evidence/institutional/AI journeys.
- Accounting/revenue-recognition policy, KRA/eTIMS review, legal/privacy/security approvals.
