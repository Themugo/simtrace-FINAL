# Institutional Model Connection Map

Status: **INVENTORY STARTED — CUTOVER NOT COMPLETE**

The Stage 1C inventory contains model modules for institutional partner/member/agreement/access/audit records, government adoption/governance, officer identity/invitation/appointment/assignment/supervision/role grants/bootstrap nonce, investigation case/events, device evidence, evidence custody and notification outbox.

All seven Stage 1C model modules still use `mongoose.models` / `mongoose.model()` and therefore register on the default connection when imported. `DeviceEvidence` and `InstitutionalPartner` are mixed/shared-domain models also consumed by repairer, business-inspection, device and recovery workflows; they cannot safely be moved wholesale without a domain split and consumer migration.

The next cutover requires schema-only modules (no import-time registration), explicit connection-bound factories, a dependency-injected registry, then service migration and runtime isolation tests. No claim of authority binding is made.
