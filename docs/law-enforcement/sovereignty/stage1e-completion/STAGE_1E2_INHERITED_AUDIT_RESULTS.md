# Inherited Audit Results

Executed all 37 discovered `scripts/e2e` audit/check scripts from the repository root. Exit code 0 is reported as PASS; non-zero as FAIL. These are static/source audits, not runtime certification.

| Audit | Exit code | Result | Final output |
|---|---:|---|---|
| `auth-otp-security-audit.mjs` | 0 | PASS | } |
| `law-enforcement-stage0-foundation-audit.mjs` | 1 | FAIL | RESULT 12/14 passed |
| `unverified-prototype-route-audit.mjs` | 0 | PASS | } |
| `repairer-workstation-static-audit.mjs` | 0 | PASS | Repairer workstation static audit: 49/49 passed |
| `phase4-investigation-static-audit.mjs` | 1 | FAIL | RESULT 32/34 passed |
| `stage1e-schema-repository-audit.mjs` | 0 | PASS | } |
| `officer-governance-static-audit.mjs` | 0 | PASS | RESULT 44/44 passed |
| `platform-workspace-route-audit.mjs` | 0 | PASS | } |
| `onboarding-real-flow-audit.mjs` | 0 | PASS | } |
| `mpesa-reversal-callback-audit.mjs` | 0 | PASS | 7/7 M-Pesa reversal callback checks passed. |
| `personal-family-workflow-audit.mjs` | 0 | PASS | 20/20 checks passed |
| `enterprise-governance-honesty-audit.mjs` | 0 | PASS | } |
| `stage1c-boundary-audit.mjs` | 1 | FAIL | } |
| `institutional-static-audit.mjs` | 0 | PASS | } |
| `law-enforcement-phase2-governance-audit.mjs` | 0 | PASS | 20/20 Phase 2 governance checks passed |
| `commercial-runtime-certification-audit.mjs` | 0 | PASS | } |
| `web-mobile-commercial-integration-audit.mjs` | 0 | PASS | } |
| `finance-reporting-audit.mjs` | 0 | PASS | } |
| `business-commercial-completion-static-audit.mjs` | 0 | PASS | } |
| `check-stage1-typescript-syntax.mjs` | 0 | PASS | RESULT 6/6 files syntax-transpiled; diagnostics=0 |
| `law-enforcement-adoption-gate-audit.mjs` | 0 | PASS | 13/13 adoption-gate checks passed |
| `mobile-permission-audit.mjs` | 0 | PASS | } |
| `public-trust-claims-audit.mjs` | 0 | PASS | } |
| `static-application-audit.mjs` | 0 | PASS | } |
| `business-device-intelligence-static-audit.mjs` | 0 | PASS | } |
| `stage1d-foundation-audit.mjs` | 1 | FAIL | } |
| `stage1d-sovereignty-smoke.mjs` | 1 | FAIL | Node.js v22.16.0 |
| `p0-device-identity-history-audit.mjs` | 0 | PASS | P0 static audit: 15/15 passed |
| `runtime-contract-audit.mjs` | 0 | PASS | 4/4 runtime contract checks passed. |
| `security-performance-certification-audit.mjs` | 0 | PASS | } |
| `law-enforcement-stage1-static-audit.mjs` | 1 | FAIL | RESULT 19/20 passed |
| `personal-safety-foundation-audit.mjs` | 0 | PASS | 11/11 static contract checks passed. |
| `business-workstation-static-audit.mjs` | 0 | PASS | } |
| `payment-settlement-integrity-audit.mjs` | 0 | PASS | } |
| `commercial-static-audit.mjs` | 0 | PASS | } |
| `mobile-background-safety-audit.mjs` | 0 | PASS | } |
| `ai-intelligence-static-audit.mjs` | 0 | PASS | } |

Notable failures:
- `law-enforcement-stage0-foundation-audit.mjs`: 12/14. Existing architecture still expects legacy model wiring in two checks.
- `phase4-investigation-static-audit.mjs`: 32/34. Legacy reference contract and route/service expectations require convergence.
- `stage1c-boundary-audit.mjs`: global institutional model registrations remain.
- `stage1d-foundation-audit.mjs`: canonical resolver is not wired into the legacy active service module.
- `stage1d-sovereignty-smoke.mjs`: Node cannot load the TypeScript entry under this invocation.
- `law-enforcement-stage1-static-audit.mjs`: expects old Device `ref` metadata; schema now retains deprecated historical ObjectId fields without populate refs.

The new Stage 1E2 architecture guard was also run and failed with 14 concrete legacy dependency occurrences. No inherited check was deleted or weakened.
