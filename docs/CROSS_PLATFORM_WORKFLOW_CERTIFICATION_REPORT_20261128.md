# Cross-Platform Workflow Certification Report — 28 November 2026

## Canonical workflows inspected

- Family creation/invitations, guardian and dependent authorization, check-ins and alerts.
- Device registration/ownership, lost-device reporting and recovery status.
- Consent-bound location sharing and revocation.
- Evidence upload, private storage, MIME/size validation, hash, scanner quarantine and authorized download.
- Institutional registration, verification, staff membership, agreements, access requests, emergency authorization and audit.
- AI/intelligence purpose declaration, source validation, deterministic advisory classification and separate human review.
- Mobile notification inbox, acknowledgement and resource routing.

## Safety boundaries

- Location collection must require an active, time-bound, explicit consent/authority scope and fail closed if absent.
- Evidence remains private/quarantined when scanning is unavailable.
- AI output remains advisory and cannot itself authorize tracking, evidence access, payments or account changes.
- Commercial entitlements do not override access permissions.
- Sensitive mobile operations are excluded from stale-cache fallback and automatic offline write replay.

## Certification not performed

No authenticated browser/mobile/device integration run was possible. There were no seeded tenant A/B users, family guardian/dependent accounts, institutional staff identities, staging APIs, databases, mobile devices or push-provider receipts. Cross-platform create-on-web/update-on-mobile/verify-on-web synchronization, revocation propagation, cache invalidation, tenant denial and notification acknowledgement have not been demonstrated.

## Required next execution

Build a seeded role/tenant matrix and run each workflow across web, backend, database and mobile. For every scenario, include positive authorization, wrong-tenant resource IDs, stale sessions, revoked grants, replayed requests, cached-resource access, duplicate events and notification tap routing. Preserve request IDs, audit event IDs, DB assertions and screenshots/traces.

**Certification status:** implementation inspected; authenticated cross-platform E2E pending.
