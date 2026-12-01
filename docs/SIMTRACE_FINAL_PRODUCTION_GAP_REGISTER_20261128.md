# SIMTRACE Final Production Gap Register — 28 November 2026

| ID | Area | Gap / dependency | Risk | Required owner / evidence | Status |
|---|---|---|---|---|---|
| PAY-01 | M-Pesa | Daraja sandbox credentials, shortcode/passkey, app entitlement, callbacks and reversal credentials absent | High | Safaricom merchant onboarding; sandbox run evidence | Pending |
| PAY-02 | Stripe | Test secret, publishable key, webhook secret and sandbox account unavailable | High | Finance/provider owner; signed test events and payment/refund reports | Pending |
| PAY-03 | Bank | No bank or product selected; adapter deliberately unavailable | High | Business owner selects bank/product; official API contract and sandbox onboarding | Pending |
| PAY-04 | Settlement | No provider statement fixtures or automated statement retrieval | High | Provider statement samples; matching and exception certification | Pending |
| PAY-05 | Live release | Live feature gate must remain false | Critical | Separate release authority approval and provider/finance/legal/security evidence | Blocked |
| PAY-06 | Callback logging | Application logs redact callback tokens; CDN/WAF/reverse-proxy/load-balancer access-log behavior is not visible from this workspace | High | DevOps verifies and demonstrates query-secret redaction at every ingress/logging layer | Pending |
| AUTH-01 | OTP delivery | Africa's Talking/Twilio/SendGrid credentials and verified sandbox destinations are not configured; source now fails closed | High | Auth/provider owner configures sandbox credentials and proves OTP delivery, expiry, retry and no-code-logging | Pending |
| AUTH-02 | OTP secret management | Privileged security OTP requires `SECRET_HASH_KEY` (32+ bytes); no production secret-manager value was provided | High | DevOps provisions and tests dedicated key and rotation/recovery procedure | Pending |
| AUTH-03 | Lost privileged OTP notification | Lost-OTP state is persisted, but no security-team notification provider is connected; API now reports `notificationState: not_configured` | Medium | Connect and test the approved security alert destination and escalation policy | Pending |
| DB-01 | PostgreSQL | No PostgreSQL service or `psql`; migration execution not run | Critical | DevOps provisions disposable and staging DB; full migration logs | Pending |
| DB-02 | MongoDB | No MongoDB replica set; migrations and operational data upgrade not run | Critical | DevOps provisions replica set; migration and restore evidence | Pending |
| DB-03 | RLS | No authenticated DB identities for Tenant A/B, support, institution, family and Super Admin | Critical | Database/security team executes SELECT/INSERT/UPDATE/DELETE adversarial matrix | Pending |
| DB-04 | Concurrency | No concurrent payment/refund/renewal/evidence/invitation tests | High | Backend/database team; repeatable test evidence | Pending |
| DB-05 | Migration history | Previous duplicate version was corrected in source; deployed migration history is unknown | High | DevOps compares `supabase_migrations.schema_migrations` before rollout and reconciles version | Pending |
| WEB-01 | Browser | Playwright suite not run; dependencies and browser binaries unavailable | High | QA restores dependencies/browser stack; Chromium/Firefox/WebKit reports | Pending |
| WEB-02 | Responsive | Required viewport suite authored but not executed | High | QA screenshots and overflow/accessibility evidence at 320/360/390/430/tablet/desktop | Pending |
| MOB-01 | Android | No SDK/emulator/adb or signed credentials | High | Mobile release owner builds APK/AAB and tests real Android device | Pending |
| MOB-02 | iOS | No Xcode/simulator/Apple signing profile | High | Apple developer owner builds and tests signed iOS artifact | Pending |
| MOB-03 | Push | No real Expo push token/receipt/device lifecycle test | High | Mobile QA/provider; ticket/receipt/device interaction evidence | Pending |
| MOB-04 | Native permissions | Source permissions minimized; generated native manifest and store review not inspected | Medium | Android/iOS build review and app-store policy review | Pending |
| FLOW-01 | Cross-platform | Authenticated family/device/location/evidence/institution/AI journeys not run end to end | Critical | QA executes web→mobile→web and revocation/tenant denial scenarios | Pending |
| FLOW-02 | Emergency/panic | Legacy panic worker disabled; canonical emergency API is not mounted in mobile app | High | Product/backend design and verified emergency workflow before enabling | Pending |
| FLOW-03 | SIM change | No verified native SIM identity provider | Medium | Approved native provider and platform policy review; otherwise keep disabled | Pending |
| FIN-01 | Accounting | No selected accounting provider; controlled CSV export only | High | Finance selects chart of accounts and reconciles export with real ledger | Pending |
| FIN-02 | Revenue recognition | Recognition policy and schedules not approved | High | Qualified accountant approves policy and period-close controls | Pending |
| TAX-01 | eTIMS | No OSCU/VSCU integration or KRA certification | Critical | Tax professional and KRA onboarding/certification | Pending |
| LEG-01 | Legal/privacy | No qualified legal review, DPIA or privacy sign-off | Critical | Kenyan counsel/privacy lead; signed legal and DPIA evidence | Pending |
| LEG-02 | ODPC | Actual controller/processor registration and role classification unconfirmed | High | Privacy lead verifies registration duties and certificates | Pending |
| SEC-01 | Security | No independent penetration test or dynamic security review | Critical | Independent security assessor; resolved critical/high findings | Pending |
| ENV-01 | Runtime | Node 22.16.0 present; project engines require Node 20.x | Medium | CI/DevOps runs Node 20.x | Pending |
| ENV-02 | Dependencies | npm ci timed out; no node_modules; semantic typechecks/tests/builds unavailable | High | CI runner with registry access and lockfile install logs | Pending |
| PLAT-01 | Prototype routes | 24 legacy routes with fabricated external integration/partner/compliance/operations/location/report data have been redirected; real replacement integrations are not yet certified | High | Product/backend owner implements each approved capability against real providers and evidence before re-enabling | Pending |
| ADMIN-01 | User governance | The previous user directory was synthetic; no tenant-scoped platform-wide user listing/role mutation API is mounted in the active modular router | High | Backend implements audited Super Admin user governance with maker-checker and tenant isolation; then browser tests | Pending |
| ADMIN-02 | Platform overview | Canonical commercial aggregate endpoint exists, but no live PostgreSQL runtime or Super Admin test session was available to verify its response and role boundary | High | QA executes the Super Admin overview against staging PostgreSQL and verifies non-Super Admin denial | Pending |
| ADMIN-03 | Customer success and BI | Previous MRR/ARR/churn/health-score dashboards used in-memory sample data; no authoritative customer-health or accounting policy source is connected | High | Product/finance defines metrics, backend persists source facts, QA reconciles reports to ledgers | Pending |
