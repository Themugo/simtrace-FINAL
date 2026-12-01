# Legacy Model Dependency Elimination

Status: BLOCKED / INCOMPLETE

Added `backend/scripts/audit-stage1e2-authority-dependencies.mjs`, a CI-suitable source guard for the four legacy law-enforcement service modules.

Executed result: FAILED with 14 forbidden dependency occurrences:
- Adoption: 1 global model import.
- Hierarchy: 1 global model import.
- Officer governance: 1 governance model import, 1 officer model import, 2 default `mongoose.startSession()` calls.
- Investigation: 4 global/provider model imports and 4 default `mongoose.startSession()` calls.

The audit is intentionally failing until those imports and session calls are eliminated. No checks were suppressed.
