# SIMTRACE Phase 7 — Change manifest

## Added

- `docker-compose.phase7.yml`
- `infra/phase7/evidence-cors.xml`
- `backend/scripts/phase7-replica-set-check.mjs`
- `backend/scripts/phase7-provider-smoke-test.ts`
- `backend/__tests__/phase7-evidence.integration.test.ts`
- `docs/audit/PHASE-7-IMPLEMENTATION-REPORT.md`
- `docs/audit/PHASE-7-SECURITY-VERIFICATION.md`
- `docs/audit/PHASE-7-TEST-REPORT.md`
- `docs/audit/PHASE-7-CHANGE-MANIFEST.md`
- `docs/audit/PHASE-7-INDEPENDENT-VERIFICATION.md`
- `docs/audit/PHASE-7-OPERATIONS.md`

## Modified

- `backend/src/services/deviceEvidenceStorage.service.ts`
- `backend/src/services/deviceEvidenceScanning.service.ts`
- `backend/src/models/deviceEvidence.model.ts`
- `backend/src/models/device.model.ts`
- `backend/src/models/device.model.ts`
- `backend/src/services/evidenceCustody.service.ts`
- `backend/src/routes/device.routes.ts`
- `backend/src/config/environment.ts`
- `backend/scripts/retain-phase6-evidence.ts`
- `backend/.env.example`
- `backend/package.json`
- `app/evidence/page.tsx`
- `lib/api.ts`

## Compatibility and preserved behavior

- Existing Phase 6 model and service interfaces were extended; the evidence route continues to use the same upload-intent/completion and custody event architecture.
- The new adapters are selected only when explicitly configured; otherwise the existing fail-closed behavior remains.
- No Phase 1–6 source files were intentionally removed.
- No production credentials, cloud secrets or private signing keys were added.

## Packaging exclusions

The Phase 6 archive contained 777 runtime cache artifacts (the `node-compile-cache` tree and two empty `.hm` files). These were intentionally excluded as build/runtime caches per the delivery requirements. All 1,021 non-cache baseline files are retained.
