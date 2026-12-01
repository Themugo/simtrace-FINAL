# SIMTRACE Critical Findings and Release Blocker Register

| ID | Severity | Finding / blocker | Status | Closure evidence required |
|---|---|---|---|---|
| SEC-001 | High | JWT role and account status could remain authoritative after persisted role demotion/suspension | Internally remediated | Vitest/Mongo integration run plus independent role-demotion and disabled-account retest |
| SEC-002 | High | Plaintext `User.apiKey` could authenticate personal account routes | Internally remediated | Auth integration test and review of any historical keys; rotate/revoke any exposed legacy keys |
| SEC-003 | Medium | Proxy trust unset, making IP-based limits/logging unreliable behind Nginx | Internally remediated | Staging test proving correct client IP with spoofed X-Forwarded-For cases and configured hop count |
| SEC-004 | Medium | API CSP disabled | API remediation added | Browser/front-end CSP policy and compatibility testing remain open |
| SEC-005 | Medium | Dormant legacy Redis middleware failed open; CSRF checked header presence only | Internally remediated | Runtime test if module is ever mounted; it is not mounted in the current modular app |
| INF-001 | High | Backend production container used MongoDB root credentials | Config/bootstrap remediation added | Clean-volume Compose test and verification of `readWrite`-only app user; existing volumes need manual provisioning |
| INF-002 | High | PostgreSQL ledger not required/connected at production startup | Internally remediated in config/bootstrap | Staging startup and TLS/role verification against real PostgreSQL |
| MOB-001 | High | Production mobile builds could embed localhost API/socket endpoints | Config remediation added | EAS production build and binary inspection with real HTTPS staging endpoints |
| PERF-001 | Medium | k6 scripts used stale route and unguarded 1,000-VU profile | Script remediation added | Actual isolated staging run with synthetic data and approved load window |
| DEP-001 | Critical | Root/backend/mobile package manifests and lockfiles are inconsistent; reproducible `npm ci` not established | OPEN | Regenerate and review lockfiles under supported Node 20, install all workspaces and pass builds/tests/audits |
| SEC-006 | Critical | Independent penetration test, authenticated DAST and critical/high retest absent | OPEN | Independent assessor report and signed retest evidence |
| DB-001 | Critical | Mongo/PostgreSQL migrations, RLS, grants and tenant isolation not verified at runtime | OPEN | Disposable DB install/upgrade, tenant A/B adversarial tests, RLS evidence |
| WEB-001 | Critical | Semantic typecheck, tests, build and authenticated browser journeys not executed | OPEN | Successful clean install, semantic checks, unit/integration tests, production build and Playwright traces |
| PAY-001 | Critical | Daraja/Stripe sandbox transactions, signed events, refunds/reversals and settlement reconciliation not executed | OPEN | Provider sandbox credentials, real signed event and transaction evidence, finance approval |
| PRIV-001 | Critical | Kenyan legal/privacy review, DPIA decision and controller/processor obligations not signed off | OPEN | Kenyan counsel/DPO review, DPIA where required, documented lawful-basis and processor register |
| CHILD-001 | Critical | Child/dependent safeguards not professionally reviewed or runtime-tested | OPEN | Guardian authority/consent tests, best-interests review and privacy professional sign-off |
| PERF-002 | High | No measured baseline, load, stress, spike, soak or recovery run | OPEN | Staging metrics with workload assumptions, p95/p99/error/resource measurements and accepted thresholds |
| MOB-002 | High | No Android/iOS build, binary security review, physical device or push receipt tests | OPEN | Signed platform builds, device matrix, permissions, secure storage and push evidence |
| REL-001 | High | No actual backup restore, outage/failure injection or recovery exercise | OPEN | Verified restore, RTO/RPO measurement and worker/queue recovery evidence |
| SBOM-001 | High | No authoritative resolved SBOM or complete dependency vulnerability report | OPEN | Consistent lockfiles, generated SBOM, full SCA and remediation of exploitable findings |

## Decision rule

No critical or high finding may be closed solely because source code changed. Runtime evidence and independent retest are required where applicable. The release remains blocked while any critical release gate is open.
