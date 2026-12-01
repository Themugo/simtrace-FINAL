# Shared Schema Ownership and Separation

Status: INVENTORIED / DEFERRED

The institutional partnership schema family (`InstitutionalPartner`, `InstitutionalMember`, `InstitutionalAgreement`, authorization, access request, compliance and related records) is currently defined in `institutional.model.ts` and registered through the provider-global Mongoose model wrapper. The institutional routes are not mounted by the active provider route index, but the schema module remains globally registered through model aggregation and must be traced further before any relocation.

`InstitutionalBranch` and related business commercial schemas are referenced by provider business organization workflows. Moving these collections into the authority database without an ownership and reference migration would break provider business functionality and cross-collection relationships.

Evidence metadata/custody and institutional audit/outbox remain deferred. No binary, custody, audit or notification data was moved.

Decision: preserve current collections and workflows; do not split or migrate mixed-ownership records in this phase without a fully reconciled mapping and migration plan.
