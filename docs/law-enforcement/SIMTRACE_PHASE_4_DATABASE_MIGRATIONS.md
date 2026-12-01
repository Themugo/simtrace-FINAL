# Phase 4 Database Migration

Run `npm run migrate:phase4-investigations` from `backend/` with `MONGO_URI` or `MONGODB_URI` pointing to a disposable or approved target. The script creates the two Phase 4 collections and indexes only; it does not rewrite source records. Case creation and transition use MongoDB transactions, so a replica set or transaction-capable MongoDB deployment is required. Migration was not executed in this environment because no database connection was provisioned.
