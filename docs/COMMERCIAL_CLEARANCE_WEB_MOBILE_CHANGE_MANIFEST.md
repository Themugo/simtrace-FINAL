# Change Manifest — Commercial Clearance and Web/Mobile Checkpoint

## Foundation

- Archive: `SIMTRACE-COMMERCIAL-RUNTIME-RESTORATION-AND-CERTIFICATION-20261128.zip`
- SHA-256: `0df105b941ded906f4910b9ea295dfc7f5c30145f5dab470a7042779c340c3f0`

## Added

- `mobile/src/api/commercial.ts` — typed organization commercial API access.
- `mobile/src/screens/billing/BillingScreen.tsx` — persisted subscription, invoice and payment-attempt view with sandbox-only checkout.
- `scripts/e2e/web-mobile-commercial-integration-audit.mjs` — static web/mobile commercial integration checks.
- `docs/WEB_MOBILE_COMMERCIAL_INTEGRATION_REPORT.md` — implementation, verification, blockers and release decision.

## Updated

- `mobile/App.tsx` — register Billing screen.
- `mobile/src/screens/dashboard/DashboardScreen.tsx` — add Billing navigation entry.
- `mobile/src/api/client.ts` — prevent financial/auth endpoints from offline stale-cache reads and automatic mutation replay; await secure token writes.
- `mobile/package.json` — use Expo AppEntry so the existing `App.tsx` navigation tree is loaded.
- `mobile/app.json` — set local backend development default to port 4000.
- `package.json` — add `validate:web-mobile-commercial` script.
- `scripts/e2e/web-mobile-commercial-integration-audit.mjs` — checks navigation entry and Expo entrypoint.
- `docs/COMMERCIAL_OPERATIONS_GAP_REGISTER.md` — record the integration checkpoint and remaining blockers.

## Verification performed

- Commercial static audit: 32/32.
- Commercial runtime static audit: 30/30.
- Institutional regression static audit: 31/31.
- AI/intelligence regression static audit: 25/25.
- Shared runtime contract: 4/4.
- Web/mobile commercial integration static audit: 12/12.
- Total: 134 static checks passed, 0 failed.
- TypeScript/TSX syntax transpilation: 5/5 changed mobile files, zero syntax diagnostics.
- JSON parse checks: root package, mobile package and Expo app config passed.

## Not executed

- Dependency installation (offline cache miss for `@google/genai`).
- Semantic typecheck, complete unit tests, production builds, browser E2E, Android/iOS builds and device tests.
- Database migrations, RLS, integration tests and provider sandbox tests.

## Release classification

**NOT READY.** This is a verified source/static checkpoint, not full runtime certification. Keep live payments disabled.
