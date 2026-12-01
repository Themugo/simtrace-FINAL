# SIMTRACE Premium Homepage Redesign — 1 December 2026

## Design direction
The public homepage has been rebuilt to follow the supplied premium reference: deep navy/teal hero, bright teal primary actions, a prominent IMEI scanner, pale blue-white operational action cards, and a dark assurance footer. The page is an operational entry point for a global device-security system, not a promotional landing page.

## Implemented
- Full-width navy header with SIMTRACE shield identity and compact navigation.
- Premium hero with secure/track/protect message and a CSS-rendered device/globe visual.
- Prominent IMEI input and scan action on the homepage. It performs local 15–17 digit format validation and forwards to `/imei?q=...`; authoritative record lookup remains on the existing authenticated IMEI workflow.
- Quick access to My Devices, Find Device, Report Loss or Theft, Check Device, and People & Family.
- Organisation Access and Authorised Recovery entry points.
- Device Protection, Global Coverage, Verified Processes and Role-Based Access assurance strip.
- Responsive mobile navigation and two-column/touch-friendly mobile action cards.
- Global application navigation is hidden on `/` to prevent duplicate headers; specialist portal chrome is unchanged.

## Important integrity boundaries
- Homepage scanner does not fabricate device status or claim a successful scan.
- The existing `/imei` route remains responsible for authenticated lookup and SIMTRACE record results.
- No insurer, telecom, external registry, live carrier, or location integration is implied by this visual redesign.
- Existing specialist portals and backend architecture are preserved.

## Changed files
- `app/page.tsx`
- `app/homepage.css` (new)
- `src/App.tsx`
- `scripts/e2e/homepage-utility-first-audit.mjs`

## Verification
- Premium homepage static audit: 23 checks passed.
- TypeScript transpile syntax check: `app/page.tsx` and `src/App.tsx` passed.
- Full typecheck, production build and browser/mobile visual QA were not run because `node_modules` is absent in this environment.
