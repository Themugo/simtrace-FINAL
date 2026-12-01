# SIMTRACE Final Gap Register — 28 November 2026

| ID | Area | Remaining gap | Severity | Required owner/evidence |
|---|---|---|---|---|
| PAY-01 | M-Pesa | Daraja app/merchant sandbox credentials and actual STK/query callback runs absent | Critical | Provider owner; authenticated sandbox logs |
| PAY-02 | M-Pesa reversal | Strict receipt+amount validation implemented; provider callback authenticity model and actual reversal sandbox still require provider/security review | High | Payment/security; Daraja contract and callback evidence |
| PAY-03 | Stripe | Test secret/webhook secret absent; no signed webhook, payment or refund sandbox runs | Critical | Provider owner; signed event and transaction/refund logs |
| PAY-04 | Banks | Bank not selected; adapter intentionally fails closed | High | Business/finance; bank product, specification, sandbox and approval |
| PAY-05 | Disputes | Chargeback/dispute lifecycle not certified | High | Finance/payment; provider events and accounting tests |
| PAY-06 | Settlement | Real statements/fees absent; no settlement reconciliation run | High | Finance; statement evidence and reconciliation |
| DB-01 | Database | PostgreSQL/MongoDB/Redis runtime absent; no migrations executed | Critical | DevOps; clean install/upgrade and health evidence |
| DB-02 | Tenant security | No independent database identities or adversarial RLS tests | Critical | Security/backend; tenant CRUD denial matrix |
| DB-03 | Recovery | No concurrency/failure-injection/backup-restore exercise | High | Backend/DevOps; restore and recovery evidence |
| WEB-01 | Web | Dependency install timed out; build and semantic typecheck unavailable | Critical | DevOps/frontend; supported Node and lockfile install |
| WEB-02 | Browser | Playwright runner/browser binaries unavailable; no authenticated journey/screenshots/accessibility run | Critical | QA; trace/screenshot report |
| MOB-01 | Android | Android SDK/ADB/Expo CLI unavailable; no native build | Critical | Mobile/DevOps; Android build/install logs |
| MOB-02 | iOS | Xcode/macOS signing unavailable; no iOS build | Critical | Mobile/DevOps; signed iOS build |
| MOB-03 | Devices/push | Physical devices and Expo/push credentials absent | High | Mobile/QA; permission/token/receipt/tap evidence |
| XPLAT-01 | Cross-platform | No staging stack or seeded tenant/role accounts | Critical | QA/backend; authenticated web↔mobile evidence |
| XPLAT-02 | Revocation | No runtime stale-session/cache/revocation/tenant isolation run | Critical | Security/QA; negative test evidence |
| FIN-01 | Accounting | Chart of accounts, recognition policy and export mapping lack accountant approval | High | Qualified Kenyan accountant; signed policy and reconciliation |
| TAX-01 | eTIMS | Entity/supply tax treatment and eTIMS integration/certification not completed | Critical | Kenyan tax professional/KRA process; approved tax opinion and acceptance |
| LEG-01 | Legal/privacy | Controller/processor roles, child/location processing, DPIA and legal terms not approved | Critical | Kenyan counsel/DPO; written approval and DPIA |
| SEC-01 | Security | Independent penetration test, DAST, installed-dependency and mobile binary review absent | Critical | Independent assessor; findings and retest |
| ENV-01 | Environment | Runtime Node 22.16.0 vs declared Node 20.x; npm dependency install timed out | High | DevOps; reproducible Node 20 install |
| REL-01 | Release | No authorized production release decision | Critical | Release owner; signed release checklist |

## Closed in this execution

- **PAY-MPESA-REV-01:** previously optional M-Pesa reversal transaction-ID matching is now mandatory. Missing or mismatched original receipt facts cannot complete a refund. The refund remains `processing`/`unverified` pending manual reconciliation when a success callback lacks exact facts.
- Added `backend/src/commercial/mpesaReversalFacts.ts`, `backend/__tests__/mpesa-reversal-facts.test.ts`, `scripts/e2e/mpesa-reversal-callback-audit.mjs`, and the `validate:mpesa-reversal-callback` script.

## Release status

No critical runtime or external gate is closed by static evidence alone. Keep live payments disabled. Current decision remains **D — BLOCKED / NOT READY**.

## Security, compliance and performance certification phase additions

| ID | Area | Remaining gap | Severity | Required owner/evidence |
|---|---|---|---|---|
| DEP-01 | Dependency reproducibility | Root/backend/mobile package manifests and lockfiles disagree; clean `npm ci` cannot be established | Critical | Engineering/DevOps; reconcile manifests/lockfiles under Node 20 and pass clean installs |
| SEC-02 | Independent assessment | No independent penetration test, authenticated DAST or independent critical/high retest | Critical | Independent security assessor; signed report and retest evidence |
| DB-04 | Database runtime | Mongo/PostgreSQL migration, RLS, grants, tenant isolation and restore remain untested | Critical | Database/DevOps; disposable DB execution and tenant A/B evidence |
| PRIV-02 | Privacy/legal | Kenyan controller/processor, lawful basis, DPIA, retention, transfers and rights review not signed off | Critical | Kenyan counsel/DPO/privacy professional |
| CHILD-02 | Child safety | Guardian authority, best interests and child-data workflows not professionally/runtime verified | Critical | Privacy professional/legal counsel and QA |
| PERF-02 | Performance | No measured staging baseline, load/stress/soak or recovery metrics | High | Performance/SRE; approved staging test and metric evidence |
| MOB-04 | Mobile | No production Android/iOS build, binary review or physical-device/push receipt test | High | Mobile QA/DevOps; signed builds and device matrix |
| SBOM-01 | Supply chain | Authoritative resolved SBOM and complete SCA remain blocked by lockfile mismatch | High | DevOps/security; clean install, SBOM and full dependency scan |
| REL-02 | Reliability | No actual backup restore or failure-injection evidence | High | SRE/DBA; RTO/RPO and recovery report |
| SEC-07 | Frontend CSP | API CSP enabled, but frontend CSP requires tested Stripe/maps/API/socket allowlist | Medium | Frontend/security; browser CSP test report |
| SEC-08 | Distributed rate limits | Active global/auth rate limiters use process-local memory; multi-replica deployment requires a shared store | Medium | Backend/SRE; Redis-backed limiter and multi-instance tests |

## Security phase internal remediation

- Persisted account, current role, disabled status, token-version and persisted session checks are now centralized in active modular authentication.
- Legacy non-persisted token generation and plaintext user API-key authentication are disabled for personal-account routes.
- Proxy hop trust is bounded and configured before rate limiting; API CSP is enabled.
- Dormant legacy Redis controls and CSRF behavior fail closed.
- Production Compose provisions a scoped Mongo application user, checks it in healthcheck, requires TLS PostgreSQL and backend startup verifies PostgreSQL.
- Production mobile builds reject localhost/non-HTTPS endpoints.
- k6 profiles are staging-only, authenticated, production-host guarded and capped at 250 VUs.
- CI security workflow now includes full dependency audit, Gitleaks and CodeQL and is a production deployment prerequisite.

## Current evidence

19 validation scripts: 292 static checks passed, 0 failed; 1 production preflight check blocked by Node 22.16.0 vs declared Node 20.x. Authentication helper 9/9 direct checks and mobile config 3/3 direct checks passed. Syntax/config checks are recorded in `docs/evidence/`.

## Release status

Still **D — BLOCKED / NOT READY**. Static checks do not close independent, runtime, professional or external approval gates. Keep live payments disabled.
