# Phase 4 Deployment and Configuration

New environment variable: `SIMTRACE_LAW_ENFORCEMENT_OPERATIONAL_RELEASE=false` (default). Setting it to true alone cannot activate the routes: the adoption service must independently report `operationalAccessEnabled=true`, which this checkpoint intentionally does not do. `MONGO_URI` or `MONGODB_URI` is required for the additive index migration. Transaction-capable MongoDB deployment is required. Do not activate without formal government adoption, independent legal/security/production approvals and runtime certification.
