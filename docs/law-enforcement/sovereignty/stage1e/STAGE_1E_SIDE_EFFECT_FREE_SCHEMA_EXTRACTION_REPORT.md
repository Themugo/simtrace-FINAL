# Side-effect-free schema extraction

**Status: IMPLEMENTED / STATICALLY VERIFIED; runtime import test pending dependencies.**

Created:
- `backend/src/models/lawEnforcementGovernance.schema.ts`
- `backend/src/models/lawEnforcementOfficer.schema.ts`
- `backend/src/models/policeInvestigationCase.schema.ts`

These modules export schema definitions and TypeScript types only. They do not call `mongoose.model`, read `mongoose.models`, open connections, initialize indexes, or select a global connection. Existing `.model.ts` files are now compatibility wrappers for legacy consumers and continue to register on the default connection. The authority composition imports only `.schema.ts` modules.

The original validation, schema options, indexes, and explicit collection names were retained in the extracted definitions. Added `stage1e-schema-purity.test.ts` to verify model registry and connection state remain unchanged during imports. It has not been executed because backend dependencies are absent.

