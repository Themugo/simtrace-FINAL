# SIMTRACE Frontend Architecture

## Decision

**Authoritative frontend runtime: Vite + React SPA.** This is the runtime selected by the executable root package scripts, `index.html`, `src/main.tsx`, `src/App.tsx`, and `vite.config.ts`. The `app/` tree is currently a collection of route/page components consumed by the SPA; it is not an independently deployable Next.js application in this archive.

`next/link`, `next/navigation`, and `next/dynamic` imports are served through local compatibility adapters in `src/lib/`. These adapters are compatibility code, not evidence of an active Next.js runtime. `app/layout.tsx`, `next.config.ts`, and `next-env.d.ts` are legacy Next.js artifacts and are not loaded by the Vite entry point. They are retained pending full dependency and reference review.

## Evidence

- `package.json`: `dev`, `build`, and `preview` invoke Vite.
- `index.html`: loads `/src/main.tsx`.
- `src/main.tsx`: creates the React root and renders `src/App.tsx`.
- `src/App.tsx`: owns the SPA shell and page routing.
- `vite.config.ts`: configures React, Tailwind, aliases and browser environment compatibility.
- `vercel.json`: was inconsistent with the active runtime (`framework: nextjs`, `.next` output); it has been changed to Vite and `dist` with SPA fallback.
- `package-lock.json`: its original dependency root described Next.js 15 / React 18, while the original `package.json` described Vite 6 / React 19. This lockfile remains an unresolved release blocker because registry access was unavailable for safe regeneration.

## Authoritative ownership

| Concern | Owner | Status |
|---|---|---|
| HTML document | `index.html` | Active |
| Browser entry | `src/main.tsx` | Active |
| Application shell | `src/App.tsx` | Active |
| Client-side route matching | `src/App.tsx` `PageRouter` | Active, manual route table |
| Page components | `app/**/page.tsx` | Active when imported and mapped |
| Next API compatibility | `src/lib/next-*.tsx` | Active compatibility adapters |
| Next server layout | `app/layout.tsx` | Inactive under Vite |
| Next config | `next.config.ts` | Legacy / inactive |
| Vercel framework | `vercel.json` | Corrected to Vite; deploy not tested |

## Runtime notes and remaining risks

1. The SPA router is hand-written and must be kept in sync with page modules.
2. A source page is not reachable unless it is imported and mapped in `src/App.tsx`.
3. Before this reconciliation, `/developers` was matched by an earlier alias to `DeveloperPlatformPage`, making the later `DeveloperPortalPage` branch unreachable. The duplicate condition has been corrected: `/developer` and `/api-docs` remain aliases for the first page; `/developers` now reaches the separate developer portal.
4. There are 89 `app/**/page.tsx` files. The SPA lazy-imports 65 page modules including the not-found page; 25 page files are not currently lazy-imported. Their disposition is recorded in `FRONTEND-ROUTE-REGISTRY.md`.
5. Existing frontend code references `process.env.NEXT_PUBLIC_*`. The Vite config now injects only the four explicit public configuration variables (API URL, socket URL, Stripe publishable key, VAPID public key). It does not expose arbitrary server environment variables.
6. Browser navigation adapters should be tested for nested/dynamic routes and browser back/forward behavior.
7. Root `package-lock.json` must be regenerated from the authoritative manifest before `npm ci` or deployment can be certified.

## Deployment target

The repository's Vercel configuration and deployment documentation indicate Vercel as the intended frontend host. The active build output is Vite `dist/`, not Next `.next/`. The Vercel configuration has been aligned to Vite. A real Vercel deployment and SPA deep-link smoke test remain **NOT TESTED**.
