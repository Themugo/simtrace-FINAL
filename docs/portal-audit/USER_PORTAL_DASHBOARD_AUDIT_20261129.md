# SIMTRACE Personal User Portal and Dashboard — Audit & Initial Convergence

**Date:** 2026-11-29  
**Foundation archive:** `SIMTRACE-FULL-PROJECT-STAGE1E-FINAL-20261129.zip`  
**Foundation SHA-256:** `5f647810669acccb98af5f6298d9590f0d3f3293bfbe7cd8d05914c690bcbbba`  
**Scope:** Personal user web portal, dashboard routing, family entry points, notification/activity surface, account settings and related backend contracts.

## Executive result

The project already contains a substantial personal account page at `app/personal/page.tsx`, a family management page at `app/guardian/page.tsx`, personal preferences and emergency pages, and device/recovery/alerts pages. However, the active frontend runtime is the Vite React SPA (`src/App.tsx`), not the file-system Next.js router. The SPA route table already registered `/guardian`, but did not register `/personal`, `/personal/preferences` or `/personal/emergency`. The global navigation already linked to `/personal`, so those links could resolve to the SPA not-found page. `/dashboard` redirected ordinary users to `/devices`, and successful ordinary-user login also defaulted to `/devices`.

## Findings

### P0/P1 findings

1. **Personal portal route was not wired into the active SPA.** Fixed in this checkpoint by registering `/personal`.
2. **Personal preferences and emergency routes were not wired into the active SPA.** Fixed in this checkpoint by registering `/personal/preferences` and `/personal/emergency`. The `/guardian` route was already present and was retained without duplication.
3. **Canonical user landing destination was inconsistent.** Fixed: ordinary users now land on `/personal` after login and `/dashboard` compatibility routing. Admin/super-admin routing remains separate.
4. **Personal dashboard had no recent activity panel.** Fixed: the page now requests the authenticated alerts API and renders recent recorded alerts, an honest empty state, or a service-unavailable state. No synthetic activity is generated.
5. **Profile security UI contained simulated security state.** The foundation seeded a TOTP secret, sample hardware key and recovery codes, and simulated successful enrollment with timers/demo code. Fixed in this checkpoint: removed the fake secret, sample key, recovery-code generator, demo code and simulated enrollment handlers. The security tab now clearly states that MFA/passkeys/recovery codes are unavailable and makes no protection claim. Real server-backed MFA/WebAuthn integration remains future work.
6. **Personal workspace layout is not yet at the approved target.** The current personal page uses the global top navigation and a centered content grid. The previously approved direction calls for a personal-account-centered workspace with a navy sidebar, protection status, devices, family, quick actions, activity, notifications, privacy and security. This checkpoint wires the existing page into the application and adds recent alerts; the full dashboard redesign remains the next implementation stage.

### Data and safety observations

- Device records are fetched from the authenticated `/api/devices` client method.
- Family relationship capacity is fetched from `/api/family-safety/relationships/capacity`; server-side limits remain two active guardians per person and two active dependants per guardian.
- Pending family invitations are loaded from `/api/family-safety/invitations/pending`.
- Recent notifications are fetched through `api.alerts({ page: '1', limit: '4' })`.
- The dashboard uses explicit failure states and does not turn failed device reads into a zero-device claim.
- Emergency page text states that guardian reporting requires explicit emergency-assistance permission and that panic activation does not automatically contact police or ambulance.
- Preferences page states that defaults do not replace individual consent grants.
- Personal device dashboard does not request current or live location as a side effect of rendering.

## Changes in this checkpoint

1. `src/App.tsx`
   - Added lazy page imports and SPA route registrations for `/personal`, `/guardian`, `/personal/preferences` and `/personal/emergency`.
2. `app/dashboard/page.tsx`
   - Ordinary authenticated users now redirect to `/personal`; admins and super-admins remain routed to `/admin`.
3. `app/login/page.tsx`
   - Default post-login destination for ordinary users is now `/personal`; admin/super-admin routing remains `/admin`.
4. `app/personal/page.tsx`
   - Added recent alert state and authenticated API fetch.
   - Added recent activity list, notifications link, and explicit unavailable/empty states.
5. `scripts/e2e/unverified-prototype-route-audit.mjs`
   - Updated its route expectation to the new canonical personal portal destination without weakening the no-synthetic-data assertion.
6. `scripts/e2e/personal-portal-dashboard-audit.mjs`
   - Added a 16-check static audit for route wiring, authenticated data sources, family limits, emergency consent messaging and preference safeguards.

## Verification

- Foundation SHA-256: verified.
- Foundation ZIP integrity: passed (2,315 entries).
- Personal portal/dashboard static audit: **19/19 passed**.
- Updated inherited unverified-prototype-route audit: passed.
- Full discovered `scripts/e2e/*.mjs` suite: **34/42 exit-zero; 8 non-zero**.
- The eight non-zero results are pre-existing law-enforcement sovereignty/legacy-reference findings, staging environment prerequisites, a Node 20.x versus local Node 22.16.0 preflight mismatch, and a sovereignty smoke script that cannot load TypeScript under its current invocation.
- No root or backend `node_modules` were present.
- `npm run type-check` was attempted and failed because React, React DOM, Lucide, Node types and other dependencies are not installed. The initial run also exposed a duplicate GuardianPortalPage declaration introduced during route convergence; that duplicate was removed and the route audit rerun. The remaining TypeScript errors are dependency/type availability errors; no claim of a successful semantic typecheck is made.
- `npm run build` was attempted; Vite was unavailable/permission denied.
- `npm test -- --run` was attempted; Vitest was unavailable/permission denied.
- No Playwright/browser test or live backend workflow was run.
- Node: `v22.16.0`; npm: `10.9.2`.
- Docker executable was unavailable in this environment.
- No production database or user records were changed.

## Remaining work before portal release

1. Redesign the personal workspace into the approved responsive navy-sidebar layout.
2. Add protection-status cards based only on authoritative API results.
3. Complete device lifecycle views and authorized recovery tracking without exposing owner-only data to other roles.
4. Integrate family circle, guardian/dependant relationships, invitations, consent, check-ins and safeguarding alerts into the dashboard.
5. Add recent activity and notification acknowledgement using the existing authenticated alerts APIs.
6. Build personal privacy/preferences and account security settings against real backend endpoints.
7. Remove all simulated TOTP/WebAuthn/recovery-code behavior and only show verified security status returned by backend APIs.
8. Add user settings, logout/session revocation, and responsive keyboard/screen-reader checks.
9. Run actual typecheck/build, unit/integration tests and browser tests at 320/360/390/430px and desktop widths.

## Status

**Initial portal convergence implemented; not yet portal-release certified.** The personal portal, preferences and emergency routes are now registered in the SPA; the existing guardian route is preserved. Ordinary users land on the personal portal, and recent activity is connected to the authenticated alerts API. Real server-backed MFA/WebAuthn integration and the missing full dashboard redesign remain outstanding; the misleading simulated security UI has been removed.
