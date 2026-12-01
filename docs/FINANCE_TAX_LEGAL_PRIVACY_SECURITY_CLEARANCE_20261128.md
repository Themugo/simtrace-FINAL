# SIMTRACE Finance, Tax, Legal, Privacy and Security Assessment — 28 November 2026

## Finance and accounting

Existing source includes canonical invoice/payment/refund/reversal/credit-note/revenue records, finance summaries, approved account mappings and a controlled accounting export workflow. The export creates balanced debit/credit rows by currency, hashes the export, requires a separate approver, supports CSV delivery and records an external reference. No accounting vendor was selected, so no direct accounting API integration was invented.

Not approved or runtime verified:
- chart of accounts and tax-account mapping;
- revenue recognition policy, performance obligations and deferral schedules;
- MRR/ARR/churn definitions;
- provider fees and net settlement accounting;
- period close, write-off and adjustment policy;
- refund/reversal journal treatment;
- accounting export reconciliation against a real finance ledger.

Finance and qualified accounting review are required before any live billing release.

## Kenya tax and eTIMS

KRA states that persons engaged in business are required to onboard eTIMS and issue electronic tax invoices. KRA's system-to-system integration is provided through OSCU or VSCU, and taxpayers or third-party integrators must complete development, testing, vetting and certification before commencing integration. KRA also states that each eTIMS solution has its own invoice number sequence and credit notes must be generated from the solution that raised the original invoice.

SIMTRACE currently produces internal invoice records/PDFs and a configurable tax-rule framework; it does not have a verified eTIMS OSCU/VSCU adapter or KRA certification. Its PDFs must not be described as KRA-certified tax invoices. A Kenyan tax professional must determine SIMTRACE's registration/tax treatment and the applicable eTIMS path, then provide the official technical specification, taxpayer credentials and certification plan.

Official references:
- KRA eTIMS overview: https://www.kra.go.ke/helping-tax-payers/faqs/learn-about-etims
- KRA system-to-system integration: https://www.kra.go.ke/business/etims-electronic-tax-invoice-management-system/learn-about-etims/etims-system-to-system-integration
- KRA eTIMS solutions and credit-note sequencing: https://www.kra.go.ke/business/etims-electronic-tax-invoice-management-system/learn-about-etims/types-of-etims-solutions
- KRA notice on 2026 income/expense validation: https://www.kra.go.ke/news-center/public-notices/2323-validation-of-income-and-expenses-in-the-income-tax-returns

## Data protection and legal

SIMTRACE processes or is designed to process high-risk categories including precise location, device identifiers, family/guardian/dependent records, children's data, institutional evidence, security events and potentially cross-border data. The Data Protection Act 2019 and ODPC guidance require a lawful basis, transparency, purpose limitation, minimization, retention control, rights handling and safeguards. Children's data has heightened requirements including parent/guardian consent and protection of the child's best interests. Cross-border transfers require an appropriate legal basis and safeguards; ODPC's 2026 guidance describes safeguards and standard clauses.

Required professional work before production:
- determine controller/processor/joint-controller roles and ODPC registration requirements for the actual operating entity;
- complete a DPIA for location, child/family safety, systematic monitoring, evidence and AI/intelligence processing;
- verify lawful bases, guardian authority and child-friendly notices/consent;
- approve data sharing agreements, processor agreements and institutional agreements;
- map every hosting, analytics, AI, email, push and payment subprocessor and cross-border transfer;
- approve retention schedules, data-subject rights and deletion/restriction procedures;
- approve breach response and regulator notification procedures;
- review law-enforcement/emergency access boundaries.

Official references:
- ODPC Data Protection Act and regulations: https://www.odpc.go.ke/data-protection-laws-kenya/
- ODPC children's data guidance: https://www.odpc.go.ke/wp-content/uploads/2025/11/ODPC-%E2%80%93-Guidance-Note-for-Processing-Childrens-Data.pdf
- ODPC cross-border transfer guidance (2026): https://odpc.go.ke/wp-content/uploads/2026/09/ODPC-%E2%80%93-Guidance-Notes-for-Cross-border-Data-Transfers.pdf
- ODPC data subject rights: https://odpc.go.ke/rights-of-a-data-subject/index.html
- ODPC DPIA guidance: https://odpc.go.ke/wp-content/uploads/2024/02/ODPC-Guidance-Note-on-Data-Protection-Impact-Assessment-1.pdf

## Security

Static security contract checks pass, including institutional authorization, AI governance, commercial role separation, tenant-scoped commercial APIs, immutable financial facts, webhook signature verification source, private evidence controls and fail-closed provider activation. The INFRA-09 validator was corrected to recognize the actual dual-database architecture and now passes; secret-regression static scan passes.

No independent penetration test, dynamic API scan, dependency vulnerability scan, database RLS runtime test, secret-manager review, mobile binary review or external security sign-off was performed. These remain release blockers.

## Approval conclusion

No external finance, accounting, tax, KRA, legal, privacy, ODPC, provider or independent security approval is claimed. The approval register records these as pending and identifies the evidence required.
