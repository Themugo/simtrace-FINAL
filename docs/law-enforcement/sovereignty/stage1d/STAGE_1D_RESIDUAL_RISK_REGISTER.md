# Stage 1D Residual Risk Register

| ID | Risk | Severity | Status / required action |
|---|---|---:|---|
| R1 | Institutional models still register on default Mongoose connection | Critical | Extract schema-only modules and complete DI cutover |
| R2 | Investigation uses cross-database ObjectId references | Critical | Wire opaque-reference resolver and migrate/reconcile cases |
| R3 | Shared evidence/partner models span provider and authority domains | Critical | Split shared-domain responsibilities without breaking business/repairer workflows |
| R4 | Evidence storage remains outside authority-controlled plane | Critical | Select/provision authority storage and migrate/reconcile binaries |
| R5 | Institutional notifications/outbox not authority-local | High | Move persistence and worker to authority runtime |
| R6 | Institutional audit not independently immutable | High | Authority persistence, append-only roles, archive and tamper tests |
| R7 | Provider DB/KMS/storage/network denial unproven | Critical | Provision actual identities and execute negative tests |
| R8 | Migration/rollback not rehearsed | Critical | Approved synthetic dataset and witnessed rehearsal |
| R9 | Disaster recovery and RPO/RTO unmeasured | Critical | Authority-approved targets and restore drill |
| R10 | No browser/API E2E certification | High | Install dependencies and execute both environment suites |
| R11 | Independent security review and authority approval absent | Critical | External review and formal signed approval |
