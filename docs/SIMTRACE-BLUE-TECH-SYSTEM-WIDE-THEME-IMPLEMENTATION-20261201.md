# SIMTRACE — System-wide Blue-Tech Theme Implementation

**Date:** 1 December 2026  
**Scope:** Shared visual identity across the existing SIMTRACE application and its specialist workspaces.

## Summary

The system-wide visual foundation has been updated to the approved SIMTRACE Blue-Tech identity: deep navy `#071A35`, dark navy `#041329`, electric blue `#0866E8`, bright blue `#087BFF`, cyan `#19C8F5`, ice blue `#DCEBFA`, white and dark ink. Green, amber and red remain semantic status colours for verified/success, warning and danger states; they are not used as the primary SIMTRACE brand.

## Changes

- Updated global CSS tokens and application backgrounds from charcoal to deep navy/blue.
- Added canonical `--simtrace-*` and `--brand-*` variables for use across all routed pages.
- Added Tailwind utility compatibility overrides so existing `bg-slate-*`, border and sky/indigo utilities resolve to the new brand palette without rewriting every legacy page.
- Unified all ten shared module themes to electric-blue primary accents and cyan badge/border accents.
- Updated the global authenticated navigation shell to the deeper navy palette and cyan active/menu accents.
- Updated personal-account navigation, institutional governance/personal accents, onboarding accents and shared button contrast.
- Recoloured telecom and insurance workspaces to use navy sidebars and electric-blue/cyan brand accents while retaining light data-entry surfaces for readability.
- Recoloured repairer workspace accent tokens to electric blue and cyan.
- Added `scripts/e2e/blue-tech-system-theme-audit.mjs` to verify the system theme contract and discover all route page modules.

## Coverage

The route tree contains **113 `app/**/page.tsx` page modules**. They are mounted through the shared SPA root (`src/App.tsx`), which imports the global stylesheet. The global theme and Tailwind compatibility bridge therefore apply across the routed system; shared design tokens and specialist portal themes provide consistent accents for the common and dedicated workspaces. This is a shared-system theme pass, not a claim that every page's bespoke content or every inline colour declaration has been individually redesigned.

## Static verification

- Blue-Tech system theme audit: **16/16 passed** across 113 discovered routes.
- Homepage static audit: **42/42 passed**.
- Telecom portal audit: **23/23 passed**.
- Insurance portal audit: **30/30 passed**.
- Insurance tenancy/security audit: **56/56 passed**.
- Institutional audit: **31/31 passed**.
- Platform workspace route audit: **5/5 passed**.
- Public trust claims audit: **10/10 passed**.
- Unverified prototype route audit: **31/31 passed**.

## Limitations / remaining certification

- Dependencies are not installed in this environment; full TypeScript checking, unit tests, production build and browser tests were not run.
- Visual regression review across all 113 pages and all role-specific authenticated states remains a required QA step.
- Some legacy pages still contain bespoke inline styles. The shared theme establishes a consistent baseline, but those pages may need targeted polish after browser review.
- No deployment or production configuration was changed.

## Release recommendation

Treat this as the system-wide design-token and shared-theme foundation. Before production release, install dependencies in the supported Node environment, run type-check/build/tests, and visually certify representative personal, admin, telecom, insurance, law-enforcement, repairer and mobile workflows.
