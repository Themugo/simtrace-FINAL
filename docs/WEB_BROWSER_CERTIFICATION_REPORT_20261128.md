# Web Browser Certification Report — 28 November 2026

## Existing test coverage

- Playwright configuration defines Chromium, Firefox and WebKit projects.
- `e2e/responsive-certification.spec.ts` checks public routes at 320, 360, 390 and 430 px, and tablet/desktop widths. Its current coverage is route visibility and horizontal overflow; it does not certify all authenticated workflows.
- Existing browser files cover public route smoke tests, protected route responses, registration/auth acceptance and a small API acceptance suite.
- The login SMS OTP JSX syntax defect found during this pass was corrected.

## Verification executed

- Static route/contract audits passed.
- TypeScript syntax transpilation passed across the full source tree (1,254 TS/TSX files; zero syntax diagnostics).
- No Playwright browser execution was possible. The Node Playwright package and browser binaries were not available; the shell's `playwright` command resolved to a Python package, not the project's Node test runner.
- No dedicated authenticated test accounts, seeded staging database or role-specific sessions were available.
- No screenshots, video traces, accessibility scan or browser compatibility results were generated.

## Required next execution

- Install dependencies from the committed lockfile under Node 20.x.
- Install Playwright Chromium, Firefox and WebKit binaries.
- Provision seeded personal, family guardian, institutional staff and Super Admin accounts with distinct permissions.
- Execute registration, OTP, login, session expiry, password recovery, device registration, lost-device, consent/location, family, evidence, institutional, AI, billing, refunds, admin and audit journeys.
- Run each critical journey at 320/360/390/430 px, tablet and desktop.
- Add keyboard-only and screen-reader checks, accessible form error checks, focus management, contrast scans and screenshots.
- Keep mocked provider UI tests separate from real staging integration tests.

**Certification status:** not browser-certified.
