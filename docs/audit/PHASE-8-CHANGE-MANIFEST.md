# SIMTRACE Phase 8 — Change manifest

## Added

- `.env.phase8.example`
- `docker-compose.phase8.yml`
- `infra/phase8/minio-evidence-policy.json`
- `infra/phase8/evidence-cors.xml`
- `infra/phase8/mongo-init-app-user.sh`
- `infra/phase8/mongo-init-replica-set.sh`
- `infra/phase8/setup-local.ps1`
- `infra/phase8/teardown-local.ps1`
- `backend/scripts/phase8-replica-set-certification.mjs`
- `docs/audit/PHASE-8-OPERATIONS.md`
- `docs/audit/PHASE-8-INFRASTRUCTURE-READINESS.md`
- `docs/audit/PHASE-8-IMPLEMENTATION-REPORT.md`
- `docs/audit/PHASE-8-TEST-REPORT.md`
- `docs/audit/PHASE-8-SECURITY-VERIFICATION.md`
- `docs/audit/PHASE-8-CHANGE-MANIFEST.md`
- `docs/audit/PHASE-8-INDEPENDENT-VERIFICATION.md`
- `docs/audit/PHASE-8-PRODUCTION-READINESS.md`

## Modified

- `.gitignore` — ignore `.env.phase8`.
- `backend/.env.example` — add Phase 8 local environment reference.
- `backend/package.json` — add `phase8:replica-cert` script.

## Preserved

All Phase 7 files and existing Phase 1–7 project features were retained. No earlier phase archive was modified.

## Preservation verification

- Phase 7 baseline files: 1,032
- Baseline files missing: 0
- Phase 8 files added: 17
- Existing files modified: 3
- Existing files removed: 0
