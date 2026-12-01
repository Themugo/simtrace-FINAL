# SIMTRACE Homepage Utility-First Reduction — 1 December 2026

## Decision
The root homepage is an operational entry point for a global device and user security system, not a promotional or lead-generation website.

## Changes
- Replaced the multi-section command-centre/marketing composition with a compact utility-first landing surface.
- Removed the oversized hero, promotional copy, repeated calls to action, telemetry strip, network-intelligence panels, incident-pipeline preview, workspace marketing cards, developer promotion, command launcher and decorative footer component from the root page.
- Added six direct task entry points: My devices, Find a device, Report lost or stolen, Check device identity, People & family, and Organisation access.
- Kept sign-in and account creation available in the header, plus workspace, security/privacy, help and status links.
- Added a clear role-based access notice for institutional and sensitive tools.
- Removed the homepage's simulated IMEI result flow from the active homepage composition. The homepage no longer displays fabricated device verification, network sync, risk score or ownership-confirmation claims.
- Retained the existing destination routes and the SiteConfigProvider for compatibility with the wider application.

## Verification
- `node scripts/e2e/homepage-utility-first-audit.mjs` — passed (10 checks).
- Full typecheck, production build and browser/mobile verification were not run because this working environment has no installed `node_modules`.

## Scope boundary
This change only replaces the root homepage composition. It does not delete the underlying specialist workspaces or change their access controls, APIs, data model or integrations.
