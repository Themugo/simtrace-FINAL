# SIMTRACE — Insurer Security Gap Register

**As of:** 2026-11-30  
**Scope:** Insurer Tenancy & Security Foundation milestone

| ID | Area | Current state | Remaining evidence / action | Gate |
|---|---|---|---|---|
| ISG-01 | PostgreSQL migration | Migration authored; not applied | Apply on disposable PostgreSQL; validate schema and rollback | B |
| ISG-02 | Tenant isolation | Query filters and RLS authored | Two-tenant direct DB/API negative tests | B/G |
| ISG-03 | User identity and membership | Mongo-to-PostgreSQL identity binding, verified-contact matching, authoritative Mongo invitee resolution, invitation inbox and membership state model implemented | Runtime tests against real verified accounts; confirm legacy users are mapped correctly | C |
| ISG-04 | Capability authorization | Role ceilings and capability checks implemented | Full endpoint matrix, revocation and escalation tests | C/G |
| ISG-05 | Admin bootstrap | Existing platform organization owner only | Verify onboarding/ownership evidence; additional admins require governed approval | C |
| ISG-06 | Maker-checker | Schema constraint and service assertion implemented | Transactional tests and review of all approval transitions | D |
| ISG-07 | Audit integrity | Hash chain and ordinary-role update/delete revocation implemented | Verify chain, privileges, retention, privileged DB access model | D/G |
| ISG-08 | Policy verification | Pending-only registration implemented | Authorized insurer source, signed response and coverage/device reconciliation | E |
| ISG-09 | Evidence storage | Schema and disabled adapter implemented | Private object storage, malware scanner, authenticated retrieval and retention controls | E |
| ISG-10 | Integration governance | Registry and prospective onboarding implemented | Partner agreements, secrets vault, sandbox, signed webhooks and certification | F |
| ISG-11 | Claims processing | Server and service layers fail closed | Keep disabled until independent release approval | F |
| ISG-12 | Settlement | Server-side release gate remains blocked | Signed settlement events, idempotency, reversals and reconciliation | F |
| ISG-13 | Typecheck/build | Syntax transpilation passed | Install dependencies and run full typecheck/build | G |
| ISG-14 | Browser/mobile | Existing static checks pass | Full browser and native mobile journeys | G |
| ISG-15 | Independent certification | Not performed | Independent security review and signed release record | G |

## Non-negotiable restrictions

- No claim approval, rejection, payment, settlement or recovery mutation.
- No synthetic payment references.
- No policy treated as insurer-verified without authoritative evidence.
- No public evidence URLs.
- No provider marked active based only on a configuration row.
- No cross-tenant access based on a client-supplied organization identifier.
- No claims activation until Gate F and Gate G are formally approved.
