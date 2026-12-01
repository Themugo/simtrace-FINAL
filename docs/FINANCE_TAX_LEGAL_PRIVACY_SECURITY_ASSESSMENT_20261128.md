# Finance, Accounting, Tax, Legal, Privacy and Security Assessment — 28 November 2026

## Finance/accounting source findings

The source contains:
- persisted subscription plan versions, invoices, payment attempts, credit notes, refund and reversal records;
- reconciliation exception records;
- revenue entries and a commercial finance summary;
- a controlled accounting export builder that requires active account mappings with `approved_by`, creates balanced debit/credit rows, computes an export hash and persists the prepared export idempotently.

A defect in the finance summary's invoice count was corrected. The count now derives from the invoice aggregate for the requested currency. Three regression cases were added, and a four-check static audit passes.

Limitations:
- No accountant approved the chart of accounts, recognition policy, deferred-revenue treatment, tax mappings, refund/reversal postings or period-close design.
- No accounting provider was selected; no external accounting integration was implemented or tested. The current mechanism is a controlled export preparation interface.
- No export was reconciled to an accounting system or signed trial balance.
- Provider fees, churn and customer lifetime value are explicitly reported as unavailable/not calculated where source evidence or approved definitions are absent.

## Kenya tax/eTIMS desk review

Official KRA guidance currently states that persons engaged in business are required to onboard eTIMS and issue electronic tax invoices, including persons not registered for VAT; KRA also provides system-to-system integration information. VAT-registered taxpayers are required to issue/demand electronic tax invoices and transmit invoice details through TIMS/eTIMS. KRA's VAT page describes tax invoices as serially numbered and generated from eTIMS, and describes credit notes in connection with returns/reductions in supply value.

Official references:
- KRA — Learn about eTIMS: https://www.kra.go.ke/helping-tax-payers/faqs/learn-about-etims
- KRA — eTIMS system and integration entry point: https://www.kra.go.ke/online-services/etims
- KRA — VAT auto-populated return/electronic invoice requirements: https://www.kra.go.ke/helping-tax-payers/faqs/the-vat-auto-populated-return
- KRA — VAT and tax invoice guidance: https://www.kra.go.ke/individual/filing-paying/types-of-taxes/value-added-tax
- KRA — VAT Act (Revised 2021): https://www.kra.go.ke/images/publications/VAT-Act--2013-Revised-2021.pdf

Implications for SIMTRACE:
1. Do not assume eTIMS applies only if SIMTRACE is VAT registered; KRA's published guidance is broader for persons carrying on business.
2. Determine the legal taxpayer/entity issuing each invoice and whether SIMTRACE is principal, agent, marketplace or software provider for each supply.
3. Map supplies to applicable tax treatment, VAT registration status, tax point, tax rate, invoice/credit-note fields and retention requirements with a Kenyan tax professional.
4. Obtain current KRA technical specifications and approved credentials before implementing system-to-system eTIMS.
5. Do not label internally generated invoice PDFs as KRA/eTIMS-compliant or tax-certified until actual KRA transmission/acceptance and invoice validation are demonstrated.

No tax professional has approved the tax treatment or eTIMS design.

## Kenya privacy/legal desk review

Official ODPC material identifies the Data Protection Act, 2019 and 2021 regulations as the Kenyan regulatory framework. The Act's child-data provision (section 33) requires parent/guardian consent and processing that protects and advances the child's rights and best interests, together with appropriate age-verification and consent mechanisms. ODPC's 2025 children-data guidance further discusses the distinction between consent as a lawful basis and parental/guardian consent. ODPC identifies location data as personal data and lists data-subject rights including information, access, objection, correction and deletion of false/misleading data.

Official references:
- Data Protection Act, 2019 (ODPC-hosted PDF): https://odpc.go.ke/wp-content/uploads/2024/02/TheDataProtectionAct__No24of2019.pdf
- ODPC — 2025 Guidance Note for Processing Children's Data: https://www.odpc.go.ke/wp-content/uploads/2025/11/ODPC-%E2%80%93-Guidance-Note-for-Processing-Childrens-Data.pdf
- ODPC — Data protection laws and regulations: https://www.odpc.go.ke/data-protection-laws-kenya/
- ODPC — Rights of a data subject: https://odpc.go.ke/rights-of-a-data-subject/index.html
- ODPC — FAQs (personal/location and sensitive data): https://odpc.go.ke/faqs/

Required legal/privacy review:
- Determine controller/processor roles and ODPC registration obligations for each SIMTRACE activity and entity.
- Establish lawful bases separately for account, family, child, location, evidence, institutional, fraud/security and AI processing.
- Review age assurance, parental/guardian authority, child's best interests, assent/notice, and how a child can exercise rights.
- Review DPIA requirements for location tracking, children's data, systematic monitoring and high-risk processing.
- Confirm retention schedules, deletion/restriction, access logging, cross-border transfers, subprocessors, hosting region, breach response and data-subject request SLAs.
- Review law-enforcement and emergency disclosures, institutional agreements and evidence custody.
- Approve privacy notices, terms, consent text and processor agreements.

No lawyer, DPO or ODPC has approved the platform or its processing design.

## Security desk review

- Static security/contract audits and prototype-honesty audits passed.
- Live-looking token/key patterns and private-key PEM headers were scanned after scrubbing legacy prototype values; no matches remained. This is a heuristic source scan, not an independent secret-management audit.
- No independent penetration test, DAST, dependency audit with installed dependencies, mobile binary review, production secret-store review or SOC/ISO audit was completed.
- Critical/high findings must be independently assessed and remediated before launch.

## Approval register

| Approval | Required approver | Status | Evidence still required |
|---|---|---|---|
| Finance controls | Finance lead | Pending | Approved finance policy and reconciled reports |
| Accounting | Qualified accountant | Pending | Chart of accounts, revenue recognition, balanced export reconciliation |
| Tax/eTIMS | Kenyan tax professional / KRA process owner | Pending | Tax opinion, eTIMS onboarding, approved integration/acceptance evidence |
| Legal | Kenyan counsel | Pending | Terms, contracts, authority model, law-enforcement and emergency request policy |
| Privacy/DPO | Privacy professional / DPO | Pending | DPIA, controller/processor assessment, notices, rights/retention controls |
| Security | Independent assessor | Pending | Pen-test, dependency and mobile assessment, closure evidence |
| Payment providers | Safaricom / Stripe / selected bank | Pending | Merchant onboarding, API entitlements, production credentials and sandbox evidence |
| Platform release authority | Authorized SIMTRACE owner | Pending | Formal production release approval |

**Conclusion:** engineering safeguards exist, but finance, tax, legal, privacy and security clearance is not granted.
