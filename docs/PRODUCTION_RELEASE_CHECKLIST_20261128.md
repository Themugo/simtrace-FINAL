# SIMTRACE Production Release Checklist — 28 November 2026

**Current status: HOLD — NOT READY**

## Before any production release

- [ ] Install exact dependencies under supported Node 20.x and record lockfile hash.
- [ ] Run root/backend/mobile semantic typechecks, all unit/integration tests, builds and E2E suites.
- [ ] Provision PostgreSQL, MongoDB replica set and Redis staging; run clean migrations and upgrade tests.
- [ ] Demonstrate RLS/tenant isolation with separate authenticated DB identities and adversarial CRUD tests.
- [ ] Run concurrency, deadlock, timeout, rollback, crash recovery and backup-restore tests.
- [ ] Complete Daraja sandbox transactions, callback/query validation, reversals and settlement reconciliation.
- [ ] Complete Stripe test checkout, signed webhook, duplicate/replay/invalid signature, partial/full refund and dispute tests.
- [ ] Select and certify any bank provider before enabling bank payment UI.
- [ ] Complete all settlement, refund, reversal and accounting reconciliation tests.
- [ ] Complete authenticated web journeys for personal, family, institutional and Super Admin roles.
- [ ] Complete 320/360/390/430 px, tablet and desktop responsive tests.
- [ ] Complete keyboard, screen-reader, contrast and accessibility review.
- [ ] Produce Android build and test on physical Android device.
- [ ] Produce signed iOS build and test on physical iOS device.
- [ ] Verify push token registration, provider receipts, invalid token cleanup, taps and acknowledgement on real devices.
- [ ] Complete cross-platform synchronization, revocation, stale-session and tenant-denial tests.
- [ ] Obtain finance/accounting sign-off and approved chart of accounts/revenue recognition policy.
- [ ] Obtain Kenyan tax professional review and eTIMS onboarding/integration evidence as applicable.
- [ ] Obtain legal/privacy/DPO review, including child-data and location processing, DPIA and terms.
- [ ] Obtain independent security assessment; close critical/high findings and retest.
- [ ] Confirm production secrets in approved secret manager; rotate any exposed/legacy values.
- [ ] Verify monitoring, alerting, incident response, backup and restore.
- [ ] Obtain provider go-live approvals and production credentials.
- [ ] Obtain explicit written platform release authorization.

## Payment switch

The only authorized default is:

`COMMERCIAL_LIVE_PAYMENTS_ENABLED=false`

Changing it to true requires a separate authorized release action after every applicable checklist item is evidenced. Never enable it as part of routine deployment.
