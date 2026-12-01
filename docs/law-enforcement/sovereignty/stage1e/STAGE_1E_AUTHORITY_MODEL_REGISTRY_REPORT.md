# Authority model registry

**Status: IMPLEMENTED / STATICALLY VERIFIED; DATABASE VERIFIED: NO.**

`backend/src/models/authority/authorityModels.ts` exports `createAuthorityModels(connection)`. It requires a connected explicit `Connection`, registers 12 law-enforcement models with `connection.model`, uses `connection.models` only for idempotency within that supplied connection, and never uses the global Mongoose registry. It does not register provider models.

The authority connection now sets `autoIndex: false`; schema indexes must be created through controlled migration. The factory has not been exercised against a real authority replica set. Shared institutional, evidence, custody, audit and notification models are explicitly not represented as complete in this registry.

