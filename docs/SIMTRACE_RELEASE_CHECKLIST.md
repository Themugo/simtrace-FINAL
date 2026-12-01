# SIMTRACE Production Release Checklist

**Current decision: NO-GO — D / BLOCKED.**

| Gate | Required evidence | Current status |
|---|---|---|
| 1. Provider sandbox | Daraja and Stripe success/failure/duplicate/replay/refund/reversal tests | Blocked: no credentials |
| 2. Callback security | Verified provider callback authenticity and replay protection | Partial source safeguards; runtime/security review pending |
| 3. Financial reconciliation | Authentic settlement statements, fee/refund/reversal matching | Blocked: no statements |
| 4. Database integrity | Clean migrations, RLS, tenant isolation and concurrency | Blocked: no database services |
| 5. Security review | Independent pen test, DAST, dependency and mobile assessment | Pending |
| 6. Finance approval | Accountant-approved accounting and revenue recognition | Pending |
| 7. Tax/eTIMS | Tax opinion, eTIMS onboarding/integration and required acceptance | Pending |
| 8. Legal/privacy | Counsel/DPO review, child/location safeguards and DPIA where required | Pending |
| 9. Operations | Restore exercise, monitoring, incident and rollback drills | Pending |
| 10. Release authorization | Signed approval by authorized release owner | Pending |

Do not activate live payments or deploy until every applicable gate is complete. Static audits do not substitute for these gates.
