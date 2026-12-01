# SIMTRACE Final Certification Gap Register — 28 November 2026

| ID | Area | Gap / dependency | Severity | Owner | Exit evidence |
|---|---|---|---|---|---|
| PAY-01 | Payments | Safaricom Daraja sandbox app/merchant credentials not supplied | Critical | Provider owner | Sandbox auth, STK, query, callbacks, reversal test logs |
| PAY-02 | Payments | Daraja callback contract and shared-token URL pattern require merchant-specific verification and security review | High | Payment/security | Current provider contract, callback tests, signed/secret validation evidence |
| PAY-03 | Payments | Stripe test secret and webhook signing secret not supplied | Critical | Provider owner | Signed event fixtures and successful sandbox transaction/refund logs |
| PAY-04 | Payments | Bank provider not selected; initiation is deliberately unavailable | High | Business/finance | Selected bank, official spec, sandbox, onboarding and verified callback/statement flow |
| PAY-05 | Payments | Chargeback/dispute lifecycle not certified | High | Finance/payment | Provider dispute events, workflow, accounting and tests |
| PAY-06 | Payments | Settlement statements and fee evidence not supplied | High | Finance | Provider/internal/invoice/refund/reversal reconciliation |
| DB-01 | Database | PostgreSQL, MongoDB and Redis runtime unavailable | Critical | DevOps | Clean install, upgrade, migration, schema and service health evidence |
| DB-02 | Database | RLS/tenant isolation not tested with independent database identities | Critical | Security/backend | Adversarial CRUD matrix and passing runtime test report |
| DB-03 | Database | Concurrency, rollback, crash recovery and restore not tested | High | Backend/DevOps | Failure-injection and restore evidence |
| WEB-01 | Web | Dependencies and browser binaries unavailable | Critical | Frontend/QA | Successful build, Playwright runs, traces and screenshots |
| WEB-02 | Web | Full authenticated role journeys and accessibility certification not run | High | QA/accessibility | Personal/family/institution/admin journeys and accessibility report |
| MOB-01 | Mobile | Expo dependencies and Android SDK unavailable | Critical | Mobile/DevOps | Android development and release build logs |
| MOB-02 | Mobile | Xcode, Apple signing and provisioning unavailable | Critical | Mobile/DevOps | Signed iOS build and install evidence |
| MOB-03 | Mobile | No physical devices or push provider credentials | High | Mobile/QA | Real device permission/token/receipt/tap tests |
| XPLAT-01 | Cross-platform | No seeded tenants/role accounts or staging environment | Critical | QA/backend | Authenticated web↔mobile workflow evidence |
| XPLAT-02 | Cross-platform | Revocation, stale-session, cache and tenant-isolation scenarios not executed | Critical | Security/QA | Cross-tenant negative tests and revocation propagation evidence |
| FIN-01 | Finance | Accountant has not approved chart of accounts/revenue recognition/export mapping | High | Finance | Written accounting approval and reconciliation |
| TAX-01 | Tax | Tax treatment and eTIMS applicability/integration not professionally confirmed | Critical | Tax adviser | Written tax opinion and KRA/eTIMS acceptance evidence |
| LEG-01 | Legal/privacy | Controller/processor, child data, location, DPIA and legal terms not approved | Critical | Counsel/DPO | Signed legal/privacy review |
| SEC-01 | Security | Independent penetration test and binary/dependency review not performed | Critical | Independent assessor | Pen-test, remediation and retest report |
| ENV-01 | Environment | Runtime Node 22.16.0 differs from declared Node 20.x; dependencies unavailable | High | DevOps | Supported Node and reproducible dependency install |
| REL-01 | Release | No authorized production release decision; live payment flag must stay off | Critical | Release authority | Signed release checklist and explicit approval |

## Current decision

**D — NOT READY.** No critical gate above is considered satisfied by static source inspection alone.
