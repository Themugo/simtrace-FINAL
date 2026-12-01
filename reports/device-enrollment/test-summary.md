# Device enrollment — test summary (2026-12-01, this build environment)

| Suite | Result | Notes |
|---|---|---|
| backend `npm run test:enrollment` | 110 passed / 0 failed (6 files; run 3×) | in-memory store validated by Mongoose schemas; Google/Apple/MDM mocked or synthetic |
| backend full `npx vitest run` | 8 failed / 282 passed / 135 skipped (425) | baseline: 8 failed / 172 passed / 121 skipped — same 8 failing tests (MongoDB binary download blocked; env tests) |
| root `npx vitest run` (also collects backend tests) | 38 failed / 429 passed / 239 skipped (706) | baseline: 17 failed / 291 passed / 121 skipped. 21 additional failures are backend app-level tests that previously crashed on import (D1/D2) and now run into the MongoDB/Redis blocker; 0 enrollment failures |
| web/mobile protocol interop | 5 passed | lib/__tests__/enrollment-*.test.ts |
| browser journey | 36/36 passed | scripts/e2e/device-enrollment-browser-journey.mjs → browser-journey-results.json |
| inherited validators | 39/42 pass | 3 failures identical to baseline |
| typecheck | backend 195 (=baseline), frontend 75 (baseline 184), new code 0 | mobile: 1 inherited-class error (expo-constants not installed) |
| web build | PASS (baseline FAIL) | |
