# SIMTRACE Finance, Tax, Legal and Privacy Assessment — 28 November 2026

## Finance/accounting

Source review found persisted subscription plan versions, invoices, payment attempts, credit notes, refund/reversal records, reconciliation exceptions, revenue entries and a controlled accounting-export builder. Finance summary invoice-count regression checks passed (5 direct helper cases, plus static finance audit).

No qualified Kenyan accountant approved the chart of accounts, revenue recognition, deferred revenue, refunds/reversals, payment fees, tax mapping, period-close policy or export mapping. No export was reconciled to a signed trial balance or accounting system.

## Kenya tax and eTIMS desk review

KRA's current published guidance says persons engaged in business must onboard eTIMS and issue electronic tax invoices. KRA describes system-to-system integration through OSCU or VSCU and requires development, testing, vetting and certification for self-integrators/third-party integrators. KRA also states that credit notes can only be generated from the solution used to issue the original invoice. These requirements make a generic PDF invoice or source-level API adapter insufficient evidence of eTIMS compliance.

Official sources:
- KRA eTIMS FAQ: https://www.kra.go.ke/helping-tax-payers/faqs/learn-about-etims
- KRA eTIMS system-to-system integration: https://www.kra.go.ke/business/etims-electronic-tax-invoice-management-system/learn-about-etims/etims-system-to-system-integration
- KRA eTIMS solution types: https://www.kra.go.ke/business/etims-electronic-tax-invoice-management-system/learn-about-etims/types-of-etims-solutions

Required before implementation/claim:
- identify the SIMTRACE legal taxpayer and the entity issuing each invoice;
- determine whether SIMTRACE acts as principal, agent, marketplace or software provider for each supply;
- obtain tax-professional advice on VAT status, tax point, rates, invoice and credit-note obligations;
- obtain current KRA OSCU/VSCU specification and sandbox onboarding;
- complete KRA testing, vetting/certification and production onboarding if system-to-system integration is selected.

No eTIMS adapter was represented as implemented or certified. No tax opinion or KRA acceptance exists in the supplied evidence.

## Legal/privacy and children

The Kenya Data Protection Act, 2019 section 33 requires parent/guardian consent for child personal data and processing that protects and advances the child's rights and best interests, together with age-verification and consent mechanisms. ODPC's 2025 guidance further discusses child-data processing and children's rights. SIMTRACE's location, family, evidence and institutional workflows require a purpose-specific assessment; guardian status must not be treated as unlimited authority for every processing purpose.

Official sources:
- Data Protection Act, 2019: https://odpc.go.ke/wp-content/uploads/2024/02/TheDataProtectionAct__No24of2019.pdf
- ODPC 2025 Guidance Note for Processing Children's Data: https://www.odpc.go.ke/wp-content/uploads/2025/11/ODPC-%E2%80%93-Guidance-Note-for-Processing-Childrens-Data.pdf
- ODPC laws and regulations: https://www.odpc.go.ke/data-protection-laws-kenya/

A Kenyan lawyer/privacy professional must assess controller/processor roles, ODPC registration obligations, lawful bases per purpose, age assurance, parental/guardian authority, child's best interests, child rights, DPIA requirements, retention, rights requests, cross-border transfers, subprocessors, breach response, institutional/legal authority and emergency disclosures. No counsel, DPO or ODPC approval is claimed.

## Approval status

Accountant: pending. Kenyan tax professional: pending. Kenyan counsel: pending. Privacy/DPO: pending. KRA/eTIMS: pending. Independent security assessor: pending. Provider production approval: pending.
