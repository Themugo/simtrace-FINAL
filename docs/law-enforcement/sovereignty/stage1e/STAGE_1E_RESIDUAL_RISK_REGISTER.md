# Stage 1E residual risk register

| Risk | Severity | Status / treatment |
|---|---|---|
| Legacy services import global model wrappers | Critical | Open; must refactor before operational route composition |
| Cross-database ObjectId refs in investigation schema | Critical | Open; preserve disabled gate and integrate opaque resolver |
| Shared institutional model contains provider-facing business records | High | Open; domain split and data ownership analysis required |
| DeviceEvidence and custody are shared with provider workflows | High | Deferred to Stage 1F with canonical metadata boundary |
| Notification/outbox models and workers remain provider-bound | High | Deferred to Stage 1G |
| Institutional audit persistence remains uncut | High | Deferred to Stage 1H |
| No replica-set integration verification | High | Blocked by dependency/database availability |
| No provider identity infrastructure denial tests | Critical | External infrastructure not provisioned |
| No actual authority deployment identity or approval | Critical | External authority action required |
| No semantic TypeScript build/Vitest run | Medium | Backend dependencies unavailable |

No authority operational access is enabled.

