# SIMTRACE Personal Account and Family Safety — Audit & Implementation Checkpoint

**Date:** 28 November 2026  
**Foundation:** `SIMTRACE-ACCOUNT-WORKFLOW-CONSOLIDATION-20261128.zip`  
**Scope:** Personal Portal, family/guardian relationships, consent capacity, personal IMEI verification, navigation and mobile family experience.

## 1. Executive result

This checkpoint corrects several source-level defects and establishes a clearer owner-first Personal Account experience. It is not a full production certification. Dependency installation timed out in the execution environment, so backend integration tests, frontend production build, browser journeys and mobile build could not be run. No external GSMA, CEIR, carrier, police or insurer integration is represented as live.

## 2. Findings and dispositions

| Area | Finding | Disposition |
|---|---|---|
| Personal portal | Personal functions were scattered across `/devices`, `/guardian`, `/location`, `/imei`, `/recovery` and `/profile` | Added `/personal` owner overview and a direct authenticated navigation entry; existing feature routes retained |
| Family invitation | Web and mobile required a raw 24-character account ID | Added email-based invitation resolution; generic response avoids confirming whether an email is registered |
| Relationship capacity | Count-only checks were vulnerable to concurrent approval races | Added unique two-slot reservation records per person/guardian; unique indexes serialize competing reservations |
| Legacy relationship records | Existing active relationships may not yet have slot reservations | Added migration and runtime backfill; migration refuses to silently truncate groups already exceeding two |
| Guardian/dependant caps | Policy was represented in source but not visible as a user-facing account allowance | Added authenticated capacity API and 2/2 counters to web and mobile family screens |
| Consent expiry | Expiry worker expired consent but left membership active and could leave capacity reserved | Worker now revokes linked active membership, clears permissions and releases the slot |
| Relationship revocation | Membership and consent revocation could leave slot capacity consumed | Membership revocation and subject consent revocation now release capacity; consent revocation also revokes linked membership |
| Safeguarding review | Any `admin` role could review without an explicit safeguarding grant | Super Admin can issue/revoke time-limited reviewer grants to existing admin accounts through a dedicated governance screen; review endpoint requires Super Admin or an active grant |
| Legacy guardian service | In-memory demo people, IMEIs, coordinates, panic alerts and minor devices were present | Removed fabricated datasets; legacy adapter now returns empty read lists and fails closed on mutations |
| IMEI API | Personal page called `/api/imei/:imei`, absent from the active modular route registry | Added authenticated `/api/imei` router and mounted it in the active API registry |
| IMEI usage | No backend-enforced personal lookup allowance existed | Added atomic per-user UTC-day quota, default 5/day, configurable by admin between 1 and 100 |
| IMEI result integrity | UI implied free/no-account lookup and external blacklist/registry certainty | Removed no-account and bulk claims; results explicitly describe internal SIMTRACE records and limitations |
| IMEI policy operations | No administrator control surface existed | Added admin policy page and audited policy update endpoint |
| Reviewer governance UX | Reviewer grant API had no Super Admin screen | Added Super Admin reviewer-grant list, create and revoke screen |
| IMEI status management | Existing admin UI used status endpoint from an unmounted route generation | Added authenticated, role-restricted status update endpoint with audit record |

## 3. Canonical relationship semantics

- `guardian` invitation: the inviter is the person being protected; the invitee is the guardian. Consent subject is the inviter and recipient is the guardian.
- `dependent` invitation: the inviter is the guardian; the invitee is the person being protected. Consent subject is the invitee and recipient is the inviter.
- Active guardians per person: at most two.
- Active dependants per guardian: at most two.
- Pending invitation/review records do not grant permissions or consume active slots.
- Active relationships require explicit acceptance and required safeguarding review.
- Unique slot indexes reserve only slots 0 and 1 for each capacity owner.
- Expiry/revocation releases the slot and removes operational access.

## 4. New/changed backend contracts

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/family-safety/relationships/capacity` | Authenticated 2/2 relationship counters |
| POST | `/api/family-safety/families/:familyId/invitations` | Accepts `inviteeEmail` (or legacy `inviteeUserId`) |
| POST | `/api/family-safety/admin/safeguarding-reviewers` | Super Admin grants time-limited safeguarding review authority |
| DELETE | `/api/family-safety/admin/safeguarding-reviewers/:reviewerUserId` | Super Admin revokes reviewer authority |
| GET | `/api/imei/policy` | Returns account's current allowance and usage |
| PUT | `/api/imei/policy` | Admin-configurable personal daily limit |
| GET | `/api/imei/:imei` | Authenticated internal-record lookup with atomic quota |
| PATCH | `/api/imei/:imei/status` | Admin/super-admin status change with audit record |

IMEI results return a masked identifier and limited device metadata. They do not return owner identity, contact details, family relationships, evidence or location. `active` means an active SIMTRACE record with SIMTRACE ownership verification; it is not an external registry guarantee.

## 5. Migration and deployment requirement

Before enabling the changed backend in a shared environment, run from `backend/`:

```bash
npm run migrate:personal-account-foundation
```

This creates/validates unique indexes for relationship slots and IMEI usage, initializes the default personal IMEI policy, and backfills slots for existing active guardian/dependant memberships. The migration deliberately aborts if existing active relationships exceed the configured caps; operators must reconcile those records explicitly rather than having the migration delete relationships.

The migration requires a reachable MongoDB deployment and valid `MONGODB_URI` or `MONGO_URI`. It should be run with a backup and during a controlled deployment window.

## 6. Validation performed

- Archive integrity of the source foundation had passed before editing.
- New static personal/family audit: 18/18 checks passed.
- Existing static onboarding audit: 10/10 passed.
- Existing mobile permission audit: 4/4 passed.
- Existing mobile background safety audit: 8/8 passed.
- Existing unverified prototype route audit: 31/31 passed.
- Existing public trust-claims audit: 10/10 passed.
- Existing runtime contract audit: 4/4 passed.
- TypeScript transpile/syntax pass for changed TS/TSX files: passed.
- Full TypeScript checks were attempted but blocked by missing installed dependencies/type definitions.
- `npm ci` was attempted in both root and backend but timed out; no dependencies were installed. An offline retry confirmed the root `package-lock.json` is materially stale relative to `package.json` (many current dependencies are absent or pinned to older React/Vite/React-Leaflet versions). The root `bun.lock` matches the current root manifest, but Bun is not installed in this environment. The backend lock also omits the declared `pg` and `@types/pg` packages. Reproducible dependency installation must be repaired in a network-enabled build environment before a production build can be certified.

## 7. Remaining blockers / not certified

1. Reconcile root and backend lockfiles with their manifests in a network-enabled build environment (root `bun.lock` currently matches the manifest; root `package-lock.json` does not), install dependencies, then run frontend/backend type checks and all relevant test suites.
2. Run the new MongoDB concurrency test against the actual MongoDB topology and ensure unique indexes are deployed.
3. Run authenticated browser journeys for registration → device registration → family invitation → acceptance → review → permissions → check-in → revocation.
4. Run iOS/Android builds and real-device tests for foreground/background location, stale-cache invalidation and push notification delivery.
5. Replace the text-only safeguarding evidence reference with a verified evidence-upload/reviewer workflow and documented legal authority checks.
6. Complete child-safety best-interest assessment, privacy impact assessment/DPIA determination and Kenyan legal/privacy review before enabling minor location features in production.
7. IMEI verification currently checks SIMTRACE internal records only. Approved GSMA/CEIR/carrier integrations, contracts and credentials remain external dependencies.
8. The full business, repairer, law-enforcement, telecom and insurance portal journeys remain phased workstreams. This checkpoint establishes personal-facing boundaries but does not certify those partner portals.
9. Full Super Admin control of all admin-account creation and role assignment remains a separate governance implementation/certification item. This checkpoint only governs safeguarding reviewer delegation.
10. Production release, monitoring, backup/restore and rollback certification remain outstanding.

## 8. Release recommendation

**CONDITIONALLY READY FOR STAGING INTEGRATION; NOT READY FOR PRODUCTION.**

The source checkpoint improves the Personal Account and closes several known source defects. It must not be described as fully working or production certified until dependency installation, database migration, runtime concurrency tests, browser/mobile journeys, child-safety review and release gates have passed.
