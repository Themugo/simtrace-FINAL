# SIMTRACE Production Security Release Checklist

## Must pass before any production release

- [ ] Regenerate and review root/backend/mobile lockfiles under Node 20.x; clean `npm ci` for all workspaces.
- [ ] Full semantic typecheck, unit/integration tests, production builds and dependency audit.
- [ ] Independent penetration test and authenticated DAST.
- [ ] Close and independently retest all critical/high findings.
- [ ] Clean MongoDB/PostgreSQL migration and upgrade tests.
- [ ] RLS/grants and tenant A/B adversarial access tests.
- [ ] Verified backup restore and measured RTO/RPO.
- [ ] Playwright authenticated journeys and accessibility checks.
- [ ] Android/iOS builds, binary review and physical-device tests.
- [ ] Daraja/Stripe sandbox transactions, callback authenticity, replay, refunds/reversals and settlement reconciliation.
- [ ] Measured staging baseline, load/stress/soak and recovery results.
- [ ] Kenyan privacy/legal/child-data/DPIA review and required approvals.
- [ ] Accountant/tax/eTIMS review and provider approvals.
- [ ] Monitoring, incident response and operational escalation verified.
- [ ] Explicit release-owner approval.

## Required environment controls

- [ ] `COMMERCIAL_LIVE_PAYMENTS_ENABLED=false` until separate live-payment authorization.
- [ ] MongoDB app user has only `readWrite` on the SIMTRACE application database; root is bootstrap-only.
- [ ] PostgreSQL runtime role is least-privilege and connection uses TLS.
- [ ] `TRUST_PROXY_HOPS` matches the actual trusted proxy chain.
- [ ] Production mobile builds use non-local HTTPS API/socket URLs.
- [ ] Secrets reside in a secret manager; no secrets in source or client bundles.
- [ ] Private evidence storage and scanner are operational and fail closed.
- [ ] Rate limiting is distributed if multiple backend replicas are deployed.
- [ ] Frontend CSP is configured and tested against actual external origins.

**Current state: not approved for production.**
