# SIMTRACE — Phone Repairer / Device Intelligence Deep Audit
**Assessment date:** 29 November 2026  
**Foundation inspected:** `SIMTRACE-PHONE-REPAIRER-WORKSTATION-CHECKPOINT-20261129.zip`  
**Purpose:** Reconcile the Phone Repairer dashboard with SIMTRACE's actual device-history, theft-prevention, evidence and intelligence objectives before further UI or feature implementation.  
**Assessment type:** Static source and architecture audit. No live database, production API, device hardware, carrier registry or browser session was available. Findings below distinguish source-proven behavior from runtime-unverified behavior.

## 1. Executive finding

The user's correction is valid. The current Phone Repairer workstation is too narrowly modeled as a repair-job application. SIMTRACE's repairer experience must be an operational sensor and evidence-capture point in the wider device-history and stolen-device prevention system.

The current checkpoint has an operational repair lifecycle and a link to Business Device Inspection, but it does **not** yet deliver the complete repairer-facing device intelligence workflow:
- No integrated camera/barcode/QR/OCR identifier capture workflow was found in the repairer intake UI.
- The repairer screen accepts a manually typed IMEI or serial. The device-intelligence section is an informational panel, not a scanner/history workspace.
- On intake, the frontend attempts a business inspection when an IMEI is typed. This is a single internal SIMTRACE record lookup, not a multi-source device-history search.
- Business inspection's result classifier checks a matched `Device` record's current status, ownership-verification status, security hold, lock and active dispute. It does not aggregate ownership transfers, lost-device report chronology, repair/inspection sightings, telecom events, SIM changes, device DNA, evidence records or other shop sightings into a device-history timeline.
- The mobile `DeviceScanner` explicitly returns an empty IMEI and serial number; its comments say those identifiers are not read from protected hardware APIs. It returns basic platform/model/brand/screen metadata only.
- A legacy device-DNA service exists, but no active modular route or active modular model integration was found for it in the inspected route registry. Its source uses chipset/radio/sensor/entropy signatures and a clone-matching heuristic; this is not evidence of handset IMEI flashing and must not be represented as such.
- Existing device ownership history, lost-device reporting, evidence custody, dispute/hold, transfer, location history and recovery workflows are present, but their histories are not currently assembled into the repairer inspection response.
- Business inspection has no connected GSMA, CEIR or carrier verification provider. "No adverse record" means no adverse match in the SIMTRACE internal device records available to that lookup; it is not proof of clean ownership or global registry clearance.
- The repairer dashboard's reports page currently reports repair-job counts and rows. It is not a device-intelligence, identifier-activity, repeat-sighting, incident-trend or evidence report centre.

**Conclusion:** Do not add a generic "IMEI scanner" card and declare the requirement met. The next design must be centered on an end-to-end **Device Identity & History / Repair Encounter / Incident Evidence** workflow, with the repair job as one linked operational record in the larger SIMTRACE device history.

## 2. Active runtime and architecture boundary

The inspected source identifies the active web entry as the Vite/React SPA:
- `src/main.tsx` → `src/App.tsx`.
- `src/App.tsx` lazy-loads `app/repairer/page.tsx` for `/repairer` and `/repairer/*`.
- `app/repairer/page.tsx` is therefore not merely an unused Next.js mock; the SPA router imports it as the Phone Repairer page.

The active API is the modular Express router in `backend/src/routes/index.ts`. It mounts:
- `/devices` → `device.routes.ts`
- `/imei` → `imei.routes.ts`
- `/recovery` → `recovery.routes.ts`
- `/location` → `location.routes.ts`
- `/institutional` → `institutional.routes.ts`
- `/business` → `business-inspection.routes.ts`
- `/repairer` → `repairer.routes.ts`
- plus authentication, intelligence, AI, notifications, commercial and integration routers.

This is important: several files under `backend/routes/`, `backend/services/` and `backend/legacy/` belong to earlier/legacy generations. A file existing in the repository does not prove that its endpoint is mounted in the active API. Do not build new UI against legacy routes without proving active mounting and data ownership.

## 3. Existing device identity and incident flows

### 3.1 Device registration and ownership
Active source: `backend/src/routes/device.routes.ts`, `backend/src/models/device.model.ts`, `backend/src/services/deviceIdentifier.service.ts`.

Source-supported capabilities include:
- Device registration and identifier normalization/validation.
- HMAC identifier hashing and masking.
- Ownership claims and evidence-backed ownership verification.
- Ownership history events.
- Device access permissions.
- Device transfers and transfer confirmation.
- Dispute creation, security holds and reviewer adjudication.
- Evidence upload intent, private evidence storage, malware-scan state, integrity checks and custody events.
- Device history endpoint `GET /devices/:id/history`, currently owner/device-access scoped. It returns ownership-history and verification-request events, not a public repairer-accessible universal device history.

### 3.2 First lost/stolen report and recovery
Active source: `backend/src/routes/recovery.routes.ts`, `backend/src/models/lostDeviceReport.model.ts`.

Source-supported behavior:
1. A currently verified owner reports a device.
2. The report requires owner confirmation and can include evidence.
3. The backend creates a `LostDeviceReport` case and activates it.
4. The corresponding SIMTRACE `Device` record is moved to `lost` and locked in SIMTRACE's own records.
5. Delegated access grants are revoked.
6. The action is audited and notifications are enqueued for the owner and recovery reviewers.
7. Case updates, recovery updates, reviewer assignment, information requests, escalation, rejection, closure and recovery confirmation are supported in the recovery route family.

The source explicitly says this changes SIMTRACE's internal device state; it does not remotely lock, locate or wipe the handset.

### 3.3 Ownership transfer and dispute
Active source: `backend/src/services/deviceTransfer.service.ts`, `backend/src/models/deviceTransfer.model.ts`, `backend/src/routes/device.routes.ts`.

The transfer workflow records sender/recipient, sale/gift/inheritance type, sale price/payment reference where supplied, terms acceptance, verification by both parties, status and dispute fields. A device dispute creates a security hold, blocks sensitive operations, preserves evidence references and requires reviewer adjudication.

This is a crucial good-faith buyer protection path. The repairer dashboard should not infer criminality from a transfer gap, incomplete ownership verification or a device alert alone. It should preserve the buyer's purchase details and refer uncertain cases for review.

### 3.4 Device evidence and chain of custody
Active source: `backend/src/routes/device.routes.ts` and `backend/src/services/deviceEvidenceStorage.service.ts` / evidence custody services.

The code includes private evidence upload intents, file status and malware-scan state, hash/size/MIME integrity checks, custody events, legal holds, signed/private downloads and export manifests. The evidence manifest explicitly cautions that it does not itself establish authorship, truthfulness, legal admissibility or source-device clock accuracy.

This infrastructure should be reused for repair intake photographs, customer-supplied proof of purchase, repair receipts, device condition, diagnostic screenshots and authorized technical evidence. These records must remain distinct from intelligence conclusions.

### 3.5 Device location history
Active source: `backend/src/routes/location.routes.ts` and location access/consent services.

A location-history API exists with explicit access checks, time range limits, auditing and consent/access control. Location is highly sensitive and must not be surfaced to ordinary repair-centre staff as part of a device-history screen. A repairer may need a narrow status such as "location evidence exists / restricted reviewer only" only if policy authorizes it; no location coordinates or route history should be disclosed to a shop by default.

## 4. Current Phone Repairer workflow — what actually happens

### 4.1 Registration and access
`app/repairer/page.tsx`:
- Loads the authenticated user's institutional dashboard.
- Filters organizations to `category === 'repair_center'`.
- Uses the shared authentication provider and registration service.
- Displays pending verification and disables operational actions until the organization is active and verified.
- Loads repairer dashboard, repair jobs and branches once approved.

### 4.2 Device intake
The current intake form captures customer name/phone/email, device type, brand/model, typed IMEI, typed serial number, condition, accessories, reported fault and one broad consent checkbox.

Backend `POST /api/repairer/repair-jobs`:
- Requires active repair-centre membership, permissions and verified/active organization.
- Requires IMEI or serial.
- Normalizes and masks the IMEI.
- Hashes serial number.
- Stores a repair job, consent record, initial custody event and repair event.
- Does not retain plaintext IMEI in the repair job document.
- Does not itself create a general-purpose device record or an identifier-observation event in the canonical device history.

The intake code attempts a business inspection after saving when an IMEI is entered. The inspection failure is caught so the repair intake remains saved. This is operationally sensible, but the interface must show an explicit unresolved verification state and a follow-up task; it must not imply the device was checked merely because intake succeeded.

### 4.3 Business device inspection
Active source: `backend/src/routes/business-inspection.routes.ts`.

Create inspection:
- Requires a verified/active organization, active member and inspection permission.
- Requires an IMEI and idempotency key.
- Normalizes, validates, HMAC-hashes and masks the identifier.
- Attempts to resolve a matching `Device` record by HMAC/raw identifier.
- Stores the matched device reference and masked identifier.

Verify inspection:
- Claims the draft inspection.
- Consumes the business verification entitlement through the commercial entitlement service.
- Reads the matched `Device` record's current `status`, `ownershipVerificationStatus`, `securityHold`, `locked` and `activeDisputeId`.
- Classifies it as reported stolen, reported lost, suspicious, restricted, incomplete or no adverse record.
- Audits the check.
- Creates an organization-scoped business case and enqueues an alert for selected adverse results.

It does **not** query or aggregate the device's entire event history. It does not search the LostDeviceReport collection directly, ownership transfer records, repair-shop sightings, device DNA, telecom history, SIM change records or external blacklists.

### 4.4 Repair lifecycle
Active source: `backend/src/routes/repairer.routes.ts` and `backend/src/models/repairJob.model.ts`.

Implemented source paths include:
- Repair job list/create/detail.
- Dashboard operational counts.
- Controlled repair status transitions.
- Attach a completed BusinessInspection to a repair job.
- Diagnosis.
- Versioned quotations.
- Staff-recorded quotation decision.
- Notes and repair event history.
- Collection confirmation.

Important limitation: quotation approval is currently recorded by a staff member through the repairer API. It is not yet a cryptographically attributable customer-originated approval via an authenticated customer portal/link. The source should not represent it as independently verified customer consent.

### 4.5 Current repairer UI gap
The `Device Intelligence` menu item renders an explanatory panel. It does not provide:
- Camera-based barcode/QR capture.
- Camera-assisted OCR.
- Multi-identifier entry and verification.
- Device-history timeline.
- Ownership/transfer history.
- First incident / subsequent sighting relationship.
- Repeat repair-shop or organization sightings.
- Device alteration / IMEI discrepancy review.
- Case creation and evidence workflow from the device encounter.
- Searchable identifier activity reports.

The repairer reports screen currently reports repair jobs and basic operational metrics, not intelligence activity.

## 5. Identifier capture audit

### 5.1 IMEI
- Repairer web form accepts manual IMEI entry.
- Business inspection requires an IMEI.
- The validator supports 15-digit IMEI with check digit and supported 16–17 digit identifiers.
- The repair job model stores only a masked IMEI, while the BusinessInspection stores masked IMEI and HMAC plus an internal matched Device reference.
- No repairer scanner workflow was found.

### 5.2 Serial number
- Repairer intake accepts manual serial number.
- The repair job stores a masked serial and SHA-256 serial hash.
- Business inspection does not accept serial number in its create schema, so serial-only repair intakes cannot receive the same intelligence lookup.
- SHA-256 without a secret is not equivalent to HMAC and may be vulnerable to guessing for low-entropy serial formats; the existing storage design should be reviewed before expanding identifier correlation.

### 5.3 Dual SIM / multiple identifiers
No repairer intake workflow was found for IMEI 1 and IMEI 2 as separate slots, eSIM/EID, MEID or additional device identifiers. Support must be based on device type, jurisdiction, platform access and lawful purpose. Avoid collecting MAC addresses or persistent hardware fingerprints merely because they exist; many are restricted, unstable or unnecessary.

### 5.4 Mobile scanner
`mobile/src/services/deviceScanner.ts` explicitly returns:
- `imei: ""`
- `serialNumber: ""`
- no IMEI read from SIM/modem/hardware APIs
- no stable device fingerprint
- basic model/brand/OS/platform/screen metadata.

Therefore the current mobile DeviceScanner is not an IMEI scanner. A realistic scanner should use:
1. Camera barcode/QR decoding for manufacturer labels or on-screen `*#06#` display when the device owner/operator voluntarily presents it.
2. OCR as a reviewable assist, never as an authoritative capture.
3. Manual entry with Luhn/check-digit validation and confirmation.
4. Optional OEM/carrier-authorized diagnostic integration where contractual access and operating-system permission allow it.
5. A provenance field for every identifier: camera barcode, OCR candidate, manual entry, OEM diagnostic, customer-provided document, etc.

The captured identifier must be confirmed by the operator and, where appropriate, the customer. The system must not claim to read protected IMEI hardware data from an ordinary web browser or generic mobile app.

## 6. Device history and correlation gap

SIMTRACE already has several separate event sources:
- Device ownership history and verification requests.
- LostDeviceReport incident history.
- Device transfer records.
- Device disputes and security holds.
- Device evidence/custody records.
- Device location history with restricted access.
- BusinessInspection records and business cases.
- RepairJob records and custody/repair events.
- Notification/audit records.
- Existing telecom/device event repository patterns in the platform integration/application workflow area.
- Legacy Device DNA / clone-analysis source, which is not proven active in the selected modular runtime.

There is no single canonical, authorized, privacy-filtered device-history query that combines these sources for repairers. The repairer currently receives a current-state inspection result, not a timeline.

A future canonical history service should produce a role-specific, provenance-aware timeline with event categories such as:
- Device registered / ownership verified.
- Ownership transfer initiated / accepted / completed / disputed.
- Lost or theft incident reported / reviewed / escalated / recovered / closed.
- Evidence submitted / integrity checked / placed on hold.
- Device presented for inspection or repair at an organization (sighting).
- Identifier mismatch / possible duplicate / reappearance.
- Telecom/operator signal only when an authorized provider has supplied it.
- Device software/identity change observation only when supported by trustworthy technical evidence.
- Case/reviewer decisions.

Every event must include source system, source record, event time, server receipt time, actor or source class, confidence/verification state, organization visibility and a clear explanation of what it does and does not prove.

Do not merge unrelated devices solely because of approximate model, shared components or a weak fingerprint. Use exact validated identifier matching or a documented confidence-bearing candidate link requiring review.

## 7. Flashing, IMEI tampering and device identity changes

The current source does not provide a verified, active repairer-facing mechanism to detect IMEI flashing or tampering.

A manual IMEI scan is a point-in-time identifier observation. It cannot prove that the device's IMEI has never been changed, nor identify who changed it.

Potential signals (subject to legal authority, provider availability and technical feasibility) include:
- A mismatch between the identifier displayed by the device and an independently authorized OEM/carrier diagnostic reading.
- A device identity/attestation change from a trustworthy OEM or managed diagnostic source.
- A carrier/CEIR observation that the same physical device or trusted hardware identity appears under inconsistent network identifiers.
- Repeated identifier changes correlated with dated, provenance-backed repair/inspection sightings.
- Verified device hardware/board replacement records that explain legitimate identity changes.

A signal should be classified as `identity_mismatch_observed`, `possible_identifier_reprogramming`, `authorized_board_replacement_recorded`, `provider_reported_identity_conflict`, or `unverified_claim` rather than automatically "criminal flashing".

Do not infer a person is a criminal from a changed identifier, a repair visit, a SIM change, a location overlap or a graph association. A repairer can submit observations and preserve evidence; only authorized investigators/reviewers can assess allegations under applicable law and evidentiary rules.

## 8. SIMTRACE product intent translated into operational outcomes

The intended system has four connected objectives:

### A. Reduce theft and resale
- Record the first verified lost/stolen incident as a dated incident anchor.
- Propagate a privacy-safe adverse status to authorized downstream checks.
- Enable subsequent repair, resale, ownership transfer and inspection encounters to query the same device history.
- Preserve evidence, notification and review trails.
- Distinguish a verified report from an unreviewed allegation.

### B. Protect good-faith buyers
- Give a buyer or repairer a clear, time-stamped result and source scope before a transaction or repair.
- Provide a documented inspection receipt/report that can show the identifier checked, source coverage, result, time, and limitations.
- Preserve transaction references, proof of purchase, seller details only where lawfully obtained, and the buyer's response.
- Allow a good-faith purchaser to raise a dispute or submit proof without being labeled a suspect.
- Preserve the sequence: acquisition time, first incident time, check time, and subsequent events. Temporal ordering matters.

### C. Reduce uninformed repair of stolen devices
- Make device-history check part of the repair intake workflow, not a separate buried screen.
- Require the repairer to record identifier provenance and the check result before proceeding to sensitive repair actions, subject to policy.
- Give an explicit `not checked`, `pending`, `provider unavailable`, `no internal adverse record`, `adverse record`, or `manual review` state.
- Preserve the repairer's acknowledgment of warnings and their action/decision.
- Offer an escalation path without exposing owner identity or restricted intelligence.

### D. Identify organized patterns for authorized investigation
- Correlate repeat sightings, identifier changes, repair locations, transfer histories and incident timing.
- Build organization/device/person/network relationship leads only from source-backed events.
- Separate an investigative lead from an evidentiary finding.
- Restrict cross-organization link analysis and identity disclosure to authorized investigative roles, with case purpose, legal basis, assignment, audit and review.
- Provide a human-reviewed case package with event provenance, evidence integrity and exculpatory/contradictory material—not a black-box criminality score.

## 9. Proposed end-to-end Repairer workflow (not yet implemented)

### Step 1 — Receive customer and device
1. Find or create customer record.
2. Select repair branch and intake operator.
3. Capture customer consent and purpose.
4. Scan identifier label / barcode / QR or enter manually.
5. Capture all applicable identifiers as separate typed records (IMEI1, IMEI2, serial, EID/other supported identifier).
6. Record capture method, operator, time, confidence and confirmation.
7. Capture make/model and visible condition.
8. Record accessories, reported fault, photographs and customer-supplied proof of purchase.
9. Create repair encounter and custody record.

### Step 2 — Resolve identity and inspect history
1. Normalize and validate each identifier.
2. Hash using keyed HMAC and preserve only masked values in routine UI.
3. Resolve exact identifier against canonical device identity index.
4. Query current device state plus permitted historical events.
5. Check first incident and incident status.
6. Check ownership/transfer/dispute state.
7. Check previous repair/inspection sightings visible under approved policy.
8. Check authorized provider status if a provider is actually configured.
9. Return source-by-source coverage and freshness.

### Step 3 — Present a decision-safe outcome
Possible outcomes:
- `NO_INTERNAL_ADVERSE_RECORD` — no adverse SIMTRACE record found; not proof of universal clearance.
- `ACTIVE_LOST_REPORT`
- `ACTIVE_STOLEN_REPORT`
- `RECOVERED_OR_CLOSED_INCIDENT`
- `OWNERSHIP_DISPUTE`
- `IDENTIFIER_CONFLICT`
- `POSSIBLE_IDENTITY_CHANGE`
- `PROVIDER_UNAVAILABLE`
- `NOT_CHECKED`
- `MANUAL_REVIEW_REQUIRED`

Display what the repairer may do next, not private owner data. Do not call an allegation a conviction or a lead a finding.

### Step 4 — Preserve good-faith and encounter evidence
- Store repairer check receipt.
- Record the staff member's acknowledgment.
- Store customer-supplied purchase proof in private evidence storage.
- Record whether repair proceeded, paused, declined or escalated, and why.
- Preserve exact event timestamps and source provenance.
- Do not silently delete or rewrite adverse checks.

### Step 5 — Repair lifecycle
Continue with diagnosis, quotation, customer approval, repair, quality control and collection, linking every event to the canonical device history and repair encounter.

### Step 6 — Incident reporting and investigation
If an authorized incident is identified:
- Create/attach a case through the existing case/recovery/governance services.
- Keep the repairer report separate from the verified incident record.
- Notify only authorized recipients.
- Allow evidence submission and reviewer assignment.
- Preserve chain of custody.
- Provide an investigation package only to authorized roles.

### Step 7 — Reporting and analytics
Repairer reports should include organization-local, privacy-filtered measures:
- Device checks by date, branch and outcome.
- Identifier capture method and failed scans.
- Checks not completed / provider unavailable.
- Adverse checks and manual reviews.
- Repair encounters paused or escalated.
- Repeat sightings within the same organization where allowed.
- Incident-to-sighting timing bands.
- Repair workflow throughput and turnaround.
- Evidence submitted and its integrity status.
- Staff acknowledgment and action compliance.
- Report generation/download audit.

Cross-shop and cross-network patterns belong in a separately permissioned SIMTRACE intelligence/investigation workspace, not the ordinary repair shop dashboard.

## 10. Recommended dashboard information architecture

### Primary left sidebar groups
1. **WORKSPACE**
   - Overview
   - My Activity
   - Tasks & Alerts

2. **DEVICE IDENTITY**
   - Scan / Identify Device
   - Device History
   - Identifier Conflicts
   - Previous Sightings (organization scope)
   - Verification Receipts

3. **REPAIR OPERATIONS**
   - New Intake
   - Repair Jobs
   - Diagnosis
   - Quotations & Approvals
   - Workbench / Repair Progress
   - Quality Control
   - Collection & Handover

4. **INCIDENTS & EVIDENCE**
   - Flagged Device Reviews
   - Submit Incident / Sighting
   - Evidence Vault
   - Escalated Cases
   - Customer Purchase Evidence

5. **CUSTOMERS & WORKSHOP**
   - Customers
   - Parts & Inventory (only when backend is implemented)
   - Technicians & Assignments

6. **REPORTS & GOVERNANCE**
   - Device Check Reports
   - Repair Performance
   - Staff Activity
   - Notifications
   - Audit History
   - Subscription & Usage

7. **ORGANIZATION**
   - Branches
   - Staff & Permissions
   - Business Profile
   - Settings
   - Help & Support

### Device identity workspace layout
- Header: Scan another device / manual lookup / recent checks.
- Identifier capture panel: camera scanner, manual entry, identifier type, source/provenance, confirmation.
- Device identity card: masked identifiers, make/model, exact-match state, verification timestamp.
- History timeline: incident, ownership, transfer, inspection, repair sightings, evidence and reviewer events with source badges.
- Risk/decision panel: outcome, scope, limitations, permitted next action, acknowledgement.
- Actions: create repair intake, save check receipt, submit evidence, request review, report sighting.
- No owner location or sensitive personal identity is shown to ordinary repair staff.

### Navigation behavior
- Desktop: persistent collapsible sidebar, grouped menu with active section, top bar with back/forward, breadcrumbs, organization/branch switcher, notifications and account/logout.
- Mobile: drawer for full navigation; compact bottom actions for Scan, Intake, Jobs and Alerts. The bottom bar must never cover scrollable content or form submission controls.
- Back/forward must preserve deep links and selected repair/inspection state; refresh and direct URLs must work.
- Login, session expiry, unauthorized organization selection and logout must use the existing shared auth flow.

## 11. Reports and event model requirements

The current repair reports are not sufficient for SIMTRACE's purpose.

A device check/report should be a durable point-in-time snapshot with:
- Check/report reference.
- Organization and branch.
- Actor and role.
- Device/identifier reference and masked value.
- Identifier type and capture provenance.
- Exact check time and server receipt time.
- Source systems queried.
- Source coverage and provider availability.
- Match semantics (exact, candidate, none).
- Current device status and active incident reference, if the caller is allowed to see them.
- Historical event summary permitted for this role.
- Result and limitations.
- Staff acknowledgment and subsequent action.
- Report digest/integrity metadata.
- Audit trail and retention classification.

The canonical event model should distinguish:
- `DEVICE_REGISTERED`
- `OWNERSHIP_VERIFIED`
- `OWNERSHIP_TRANSFER_INITIATED`
- `OWNERSHIP_TRANSFER_COMPLETED`
- `OWNERSHIP_TRANSFER_DISPUTED`
- `LOST_REPORT_SUBMITTED`
- `THEFT_REPORT_SUBMITTED`
- `INCIDENT_REVIEWED`
- `INCIDENT_CONFIRMED_OR_REJECTED`
- `DEVICE_RECOVERED`
- `DEVICE_INSPECTED`
- `REPAIR_INTAKE_RECORDED`
- `IDENTIFIER_CAPTURED`
- `IDENTIFIER_MISMATCH_OBSERVED`
- `POSSIBLE_IDENTITY_CHANGE`
- `EVIDENCE_SUBMITTED`
- `EVIDENCE_INTEGRITY_VERIFIED`
- `CASE_ESCALATED`
- `REPAIR_COMPLETED`
- `DEVICE_RELEASED`

Each event must be immutable or append-only for audit purposes; corrections should be compensating events with actor, reason and reference to the superseded event.

## 12. Critical gaps and priorities

| Priority | Gap | Why it matters | Required next work |
|---|---|---|---|
| P0 | Repairer check only reads current internal Device state | Cannot fulfill device-history or first-incident objective | Canonical history aggregation contract, provenance and access policy |
| P0 | No repairer scanner/capture flow | Staff may mistype identifiers and cannot consistently record provenance | Camera barcode/QR, OCR assist, manual fallback, dual IMEI and serial capture |
| P0 | BusinessInspection requires IMEI; serial-only encounters are not checked | Misses supported identifiers and non-IMEI devices | Identifier registry and typed identifier resolution |
| P0 | No active repairer incident/sighting submission path | Repair encounters do not become useful future history events | Append-only device sighting/repair encounter event |
| P0 | No active evidence-to-repair case workflow | Good-faith evidence and suspicious encounter evidence are not connected | Reuse private evidence vault and case/recovery workflow |
| P1 | No first incident chronology in repairer view | Cannot explain whether purchase/repair preceded or followed report | Role-safe incident timeline and point-in-time check receipt |
| P1 | No repeat-sighting / identifier-conflict workflow | Cannot surface potential organized patterns | Exact-match event correlation and reviewer queue |
| P1 | No credible IMEI flashing detection | A manual scan cannot detect historical identifier changes | Authorized OEM/carrier/device-attestation signal contract; do not overclaim |
| P1 | Device DNA legacy source is not active modular route | Legacy code must not be mistaken for production feature | Architecture decision and independent validity/security review before activation |
| P1 | Reports only show repair-job metrics | Does not measure SIMTRACE anti-theft value | Device-check, incident, evidence and repair compliance reporting |
| P1 | Repairer quotation decision is staff-recorded | Does not establish customer-originated consent | Customer portal or signed expiring approval link with identity confirmation |
| P1 | Provider coverage absent | Internal no-match is not global clearance | Authorized CEIR/GSMA/carrier provider onboarding |
| P1 | Repair-specific entitlements not reconciled | Commercial access/usage may not match repairer usage | Canonical org mapping and feature entitlement contract |
| P2 | No inventory backend | Sidebar would otherwise be misleading | Build only after repairer core/device-history workflow |
| P2 | No repairer-specific PDF history receipt | Customer/repairer needs durable proof | Privacy-filtered signed report snapshot and private artifact storage |
| P2 | No dedicated cross-shop investigation console integration | Network patterns remain fragmented | Authorized intelligence graph/case integration with legal controls |

## 13. Safeguards for the anti-theft and anti-wrongful-arrest mission

SIMTRACE should be an evidence and prevention platform, not an automated guilt engine.

Required distinctions:
- A device has an active stolen report ≠ the current possessor stole it.
- A repair shop checked a device ≠ the shop knew it was stolen.
- A buyer acquired a device after an incident ≠ proof they knew the device was stolen.
- An identifier changed ≠ proof a named person flashed it.
- A device appeared near another device/person ≠ proof of criminal association.
- No internal match ≠ clean title or universal clearance.
- A device history record ≠ proof every event in the record is true; provenance and review status must be shown.

The system should preserve potentially exculpatory evidence:
- Purchase date/time and receipt.
- Seller details as lawfully supplied.
- Check time and result shown to buyer/repairer.
- Customer/repairer response to warning.
- Whether the incident was reported before or after acquisition.
- Device transfer and ownership history.
- Repairer action and reason for proceeding/pausing.
- Review decisions and later correction/recovery outcomes.

Identity disclosure, cross-organization graph analysis and law-enforcement exports must be purpose-bound, authorized, logged and reviewable.

## 14. Design and implementation sequence — audit-first

Do not start by adding isolated scanner widgets. Execute in this order:

1. **Canonical source map:** document active routes, models and owners for device identifiers, device history, lost/theft reports, ownership transfers, disputes, evidence, telecom, location, business inspections, repair jobs, notifications and reports.
2. **Data-flow trace:** for each event, trace frontend → API → middleware/permission → service → model/database → audit/outbox → consuming dashboard.
3. **History API contract:** define role-filtered history, source provenance, event time, match semantics and no-data/unavailable semantics.
4. **Identifier contract:** define IMEI1/IMEI2, serial, EID/other types, capture provenance, confidence, normalization, HMAC keying, retention and exact-match behavior.
5. **Incident/sighting contract:** define first incident anchor, repairer encounter, repeat sightings, evidence attachment and review transitions.
6. **Scanner UX prototype:** camera permission, barcode/QR, OCR review, manual entry, dual identifiers, scan failure and offline/pending states.
7. **Repairer dashboard redesign:** integrate identity/history into intake and repair job; build grouped navigation around actual user work, not placeholder menu categories.
8. **Backend implementation:** additive schema/migrations, history service, endpoints, event consumers and authorization.
9. **Reporting:** inspection receipt, device-history summary, incident/evidence reports and operational analytics.
10. **Security and fairness testing:** tenant isolation, staff role access, false positives, false negatives, conflicting records, exculpatory evidence and audit integrity.
11. **E2E certification:** simulate device registration → first theft report → buyer check → repair shop check → evidence/incident review → subsequent sightings → recovery/correction, with controlled fixtures and no live personal data.

## 15. Required next deliverable before coding

Produce a **SIMTRACE Device Identity & History Master Dataflow and Repairer Experience Specification** containing:
- Active route registry and route-mount proof.
- Model/collection inventory.
- Event producer/consumer map.
- Existing history sources and their access scopes.
- Identifier capture feasibility by web/mobile/platform.
- Provider coverage matrix.
- Device/incident timeline schema.
- Role/permission matrix for repairers, business owners, SIMTRACE reviewers and law enforcement.
- Dashboard wireframes for overview, scan, history, flagged encounter, evidence, report and repair workflow.
- P0/P1/P2 implementation backlog with dependencies.
- Test scenarios covering good-faith buyers, repairers who did not know, confirmed stolen devices, false reports, recovered devices, identifier changes and repeated shop sightings.

**No additional dashboard features should be implemented until this source map and dataflow specification is reviewed.** The purpose is to understand SIMTRACE's existing system and connect it coherently, not to accumulate disconnected screens.
