# Legacy dependency elimination

## Result: FAIL — 14 occurrences remain

The inherited `backend/scripts/audit-stage1e2-authority-dependencies.mjs` was executed from the backend directory. It reported 14 occurrences:

- Adoption: 1 global model import.
- Hierarchy: 1 global model import.
- Officer governance: 2 global model imports and 2 default-connection sessions.
- Investigation: 4 provider/global model imports and 4 default-connection sessions.

The exact offending statements are emitted by the reproducible guard:
`cd backend && node scripts/audit-stage1e2-authority-dependencies.mjs`

The guard was not weakened, skipped or edited to manufacture a pass.
