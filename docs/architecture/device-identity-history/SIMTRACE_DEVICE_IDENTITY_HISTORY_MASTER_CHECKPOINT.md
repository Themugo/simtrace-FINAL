# SIMTRACE Device Identity & History Master Specification
**Checkpoint:** 2026-11-29  
**Foundation:** `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`  
**Method:** Source inspection of the supplied archive; no production database or external provider was accessed.

> Status vocabulary: **Verified in source** means the active code path and relevant implementation were located. **Incomplete** means a path exists but does not meet the intended end-to-end contract. **Proposed** means a design recommendation, not an implemented capability. **Runtime-unverified** means source inspection cannot establish deployed behavior.

## Milestone outcome
**Status: Specification checkpoint produced; implementation of new P0 features not yet started. Not production-certified.**

## Foundation verification
- Archive: `SIMTRACE-PHONE-REPAIRER-DEVICE-IDENTITY-HISTORY-DEEP-AUDIT-20261129.zip`
- ZIP entries: 2,003
- ZIP integrity: PASS
- SHA-256: `669f9078c47d1d489782dbf0bb3dcfab0fae60ceb91ba63b79edf72bfba131ac`
- Extracted root: `simtrace-phone-repairer`
- Git metadata: not present in archive; repository working-tree status cannot be established from this ZIP.

## Verified source findings
- React/Vite SPA and Express modular API.
- `/repairer` page is actively routed to `app/repairer/page.tsx`.
- Device, ownership claim, dispute, lost-device report, evidence/custody, business inspection and repair-job models exist.
- Business inspection is mounted and checks internal SIMTRACE device status using IMEI HMAC.
- Repair intake accepts IMEI or serial, stores masked identifier/serial hash and links an inspection snapshot where available.
- Repairer API provides dashboard, branches, repair jobs, device check, diagnosis, quotations and transitions.
- Mobile scanner does not read protected IMEI/serial values.
- Evidence custody and legal-hold structures exist.
- Location history has consent and encrypted coordinate design and must remain excluded from repairer view.

## P0 blockers
1. Canonical history aggregation service is absent.
2. Inspection does not establish complete LostDeviceReport chronology in its result contract.
3. RepairJob lacks canonical Device link for all encounters.
4. Serial-only intake is not supported by current business inspection identity check.
5. Scanner camera/OCR experience is not implemented in the active repairer workspace.
6. Immutable warning acknowledgment/receipt needs end-to-end proof.
7. Evidence linkage for unmatched repair jobs needs design.
8. Branch and tenant isolation require route-by-route runtime tests.

## External dependencies
- OEM/carrier diagnostic and attestation contracts, credentials and legal approvals.
- Production malware scanner/object storage configuration and delivery assurance.
- Production database replica set, indexes and environment configuration.
- Physical Android/iOS device testing for camera scanning and OCR.
- Provider registry coverage definitions, if any provider is later onboarded.

## Unresolved questions
- Are MongoDB transactions enabled in every target deployment?
- What is the authoritative source for all ownership transfer history in the deployed dataset?
- Are repairer staff role permissions complete and consistently enforced for every route?
- What are actual evidence storage and malware scanning providers in production?
- What provider, if any, supplies external lost/stolen registry data?
- What jurisdiction-specific data retention and lawful disclosure policies have been approved?

## Readiness decision
**Ready for implementation planning; not ready for production release of a unified device-history feature.** Implement P0 in small migration-safe increments, beginning with data contract and history aggregation tests, then incident chronology, repair encounter linkage and role-safe warning receipts. Do not redesign the entire repairer UI before these API contracts are stable.

## Evidence and limitations
This checkpoint is based on archive source inspection and structural checks. It does not claim full TypeScript compile, test suite, MongoDB migration, API integration, browser E2E, provider sandbox, production deployment or live notification certification.
