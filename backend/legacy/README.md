# Legacy Backend Archive

This directory contains the previous SimTrace backend generation retained for migration reference.

It is **not mounted by `backend/src/app.ts`**, is excluded from `backend/tsconfig.json`, and must not be imported by production code.

The legacy sample cell-tower implementation was intentionally removed. The canonical backend uses the provider contract in `backend/src/providers/cell-tower.provider.ts` and fails closed when no provider is configured.
