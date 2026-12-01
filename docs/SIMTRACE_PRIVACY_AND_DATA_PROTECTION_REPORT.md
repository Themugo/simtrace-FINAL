# SIMTRACE Privacy and Data Protection Assessment

**Status:** SOURCE REVIEW COMPLETED; PROFESSIONAL APPROVAL PENDING

## Data categories identified from the implementation

| Category | Examples | Sensitivity / primary controls to verify |
|---|---|---|
| Identity and contact | Name, email, phone, account identifiers | Account verification, access control, minimization |
| Authentication | Password hashes, OTP records, sessions, tokens | Secure hashing, short-lived OTP, session revocation, log redaction |
| Device | Device identifiers, ownership, status, OS-exposed metadata | Ownership verification, purpose limitation, restricted access |
| Location | Precise coordinates, location history, consent/grant records | Explicit authority, time-bound scope, encryption, retention and revocation |
| Family/dependent | Guardian/dependent relationships, invitations, check-ins and alerts | Guardian authority, child's best interests, consent and scoped access |
| Evidence | Uploaded documents, images, hashes, scan status and custody events | Private storage, quarantine, malware scan, integrity and access audit |
| Institutional | Organization membership, staff roles, agreements and case/access requests | Verified organization, legal authority, maker-checker and audit |
| AI/intelligence | Analysis purpose, source references, outputs and human reviews | Purpose limitation, source validation, advisory-only outputs and human oversight |
| Notifications | Event metadata, recipients, acknowledgement and delivery status | Minimize sensitive preview payloads, tenant scope and retention |
| Commercial | Invoices, payment attempts, subscriptions, credit notes and settlement records | Financial access control, minimization, retention and reconciliation |

## Privacy controls observed in source and prior evidence

- Location collection is designed to require explicit opt-in and an active consent/authorization scope.
- Mobile background location is guarded by consent ID and explicit background scope.
- Sensitive mobile API reads are excluded from stale-cache fallback and sensitive writes from offline replay.
- Evidence remains private and quarantined/pending when scanning is unavailable.
- AI output is advisory and does not independently authorize tracking, evidence access or financial actions.
- Institutional access requests and emergency authorization have approval/audit workflows.
- Customer-approved support access is read-only, time-limited and restricted to commercial billing data.
- Security logs redact authorization/cookie headers and sanitize sensitive callback URL parameters.

## Unresolved professional and runtime questions

- Determine SIMTRACE's controller/processor roles, lawful bases and purposes for each data category.
- Complete or formally determine whether a DPIA is required for location, child/dependent data, profiling and institutional workflows.
- Review guardian verification and legal authority in each operating context; guardian status must not imply unlimited processing authority.
- Confirm age-appropriate notice, consent/authorization, best-interests assessment and withdrawal/revocation behavior.
- Approve retention periods and deletion/backup expiry across MongoDB, PostgreSQL, object storage, queues, logs and backups.
- Identify processors/subprocessors, processing locations, cross-border transfers and contractual safeguards.
- Verify actual data-subject request workflows and statutory response handling.
- Review breach detection, escalation and ODPC notification obligations.
- Confirm ODPC registration obligations and any required documentation.

## Reference framework for Kenyan professional review

- Kenya Data Protection Act, 2019: https://odpc.go.ke/wp-content/uploads/2024/02/TheDataProtectionAct__No24of2019.pdf
- ODPC Guidance Note for Processing Children's Data (2025): https://www.odpc.go.ke/wp-content/uploads/2025/11/ODPC-%E2%80%93-Guidance-Note-for-Processing-Childrens-Data.pdf
- ODPC data-subject rights: https://odpc.go.ke/rights-of-a-data-subject/index.html
- ODPC laws and regulations: https://www.odpc.go.ke/data-protection-laws-kenya/

This report is not a legal opinion or DPO sign-off. No regulator approval is claimed.
