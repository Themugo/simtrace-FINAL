# INFRA-09 — Security Architecture & Compliance Hardening

## Scope
Centralized authorization/policy enforcement, configuration and secret hygiene, audit integrity, HTTP security controls, rate-limit strategy, tenant isolation, privileged-operation controls, and automated security regression gates.

## Controls
- Authorization is centralized in `backend/src/security/policy.ts` and `authorization.middleware.ts`.
- Client-supplied organization IDs are never accepted as authoritative organization context.
- Audit events are append-only at the application boundary and protected from ordinary Supabase client writes.
- Audit records support a SHA-256 previous/event hash chain.
- Security-sensitive HTTP mutations are audited without recording request bodies or credentials.
- Production secrets are validated by the existing environment gate; secret values are excluded from fingerprints/log metadata.
- Helmet/CORS/rate limiting remain mandatory application middleware.
- Metrics remain token protected from INFRA-07.

## Production acceptance
1. Node 22 build/test passes.
2. Supabase migration applies cleanly and reruns safely.
3. Two-organization RLS tests prove no cross-tenant reads/writes.
4. Privileged routes reject insufficient roles.
5. Audit-chain verification finds no broken links.
6. Rate limiting is validated across multiple application instances using the production Redis strategy.
7. Secret scanning reports no committed runtime credentials.
