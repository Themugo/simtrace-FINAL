# U-03 Central Intelligence Core

U-03 extends the certified U-02 PostgreSQL foundation. It does not introduce a parallel data store or a second intelligence engine.

## Contract
- Canonical entities: device, SIM, phone number, person, account, Device DNA, location, case, incident, alert, evidence, organization.
- Relationships are tenant-scoped and confidence-bearing.
- Events are tenant-scoped and provenance-bearing.
- Truth states: OBSERVED, REPORTED, VERIFIED, DERIVED, INFERRED, DISPUTED, EXPIRED.
- Core records support temporal validity.
- Provenance identifies the source, collection method, actor where applicable, trust level and collection time.
- References connect intelligence to evidence/cases/alerts or external source URIs without silently converting references into facts.

## Authorization
Intelligence requests require authentication, organization context, VIEW_INTELLIGENCE/MANAGE_INTELLIGENCE permission, a declared purpose, sensitivity classification and additional authorization/consent controls for sensitive or restricted access. Every mutating HTTP request remains covered by the existing security audit middleware.

## Truth discipline
A derived or inferred correlation must never be represented as a verified observation. Missing provenance is represented as missing provenance; the UI does not invent it.

## Runtime boundary
PostgreSQL/Supabase is canonical. Mongo/Mongoose remains legacy and is not used by U-03 runtime code. Redis is used only for cache/infrastructure concerns already established by U-02.

## Certification
The U-03 gate checks domain schema, provenance, references, temporal validity, tenant isolation, authorization, canonical repository/API wiring, API-backed UI and anti-fabrication tests. Live staging certification remains separate until a real staging database and authenticated browser/integration run are executed.
