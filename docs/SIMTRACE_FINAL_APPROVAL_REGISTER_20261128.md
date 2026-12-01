# SIMTRACE Final Approval Register — 28 November 2026

No approval below is represented as obtained. Each must be completed by the named accountable function and evidenced in the release record.

| Approval area | Responsible reviewer | Required evidence | Status | Release condition |
|---|---|---|---|---|
| Safaricom Daraja | Safaricom merchant/API onboarding owner | Merchant/product approval, sandbox run, production credentials, callback registration, reversal entitlement and settlement format | Pending | No live M-Pesa |
| Stripe | Stripe account owner / payment provider | Account activation, test-mode certification, signed webhook evidence, refund/dispute tests, payout reconciliation | Pending | No live card payments |
| Bank provider | Business owner + selected bank | Named bank/product, API contract, onboarding, sandbox, settlement and refund/reversal capability evidence | Pending | Bank checkout stays unavailable |
| Finance | Finance lead | Pricing, refunds, dunning, invoice, tax and settlement control approval | Pending | No live billing |
| Accounting | Qualified accountant | Chart of accounts, double-entry mapping, deferred revenue, refund/reversal, period-close and export reconciliation | Pending | No finance certification |
| Tax / eTIMS | Qualified Kenyan tax professional and KRA process owner | Tax status, VAT applicability, eTIMS solution, API certification and approved tax invoice/credit-note workflow | Pending | Internal PDFs not treated as certified tax invoices |
| Legal | Kenyan counsel | Terms, institutional agreements, lawful authority, consumer/payment terms and emergency access review | Pending | No legal clearance |
| Privacy / ODPC | Data protection lead / DPO / counsel | Controller/processor role, ODPC registration, DPIA, notices, child consent, retention, transfer safeguards, processor agreements | Pending | No privacy clearance |
| Security | Independent security assessor | Penetration test, API/RLS tests, dependency scan, mobile binary review, secret review, critical/high remediation | Pending | No security clearance |
| Database | Database/DevOps lead | Clean migration, upgrade, RLS, tenant isolation, concurrency, backup/restore reports | Pending | No DB certification |
| Web/mobile QA | QA lead | Browser, responsive, native build, physical-device and push lifecycle reports | Pending | No app release certification |
| Platform release | Authorized release manager | All preceding approvals, production runbook, monitoring, rollback plan and explicit release decision | Pending | Keep all live payment gates off |
