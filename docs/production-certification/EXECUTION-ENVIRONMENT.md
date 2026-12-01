# Execution environment and command record

- Date: 2026-11-28
- Runtime: Node 22.16.0; npm 10.9.2; project declares Node 20.x.
- Git: available; archive has no `.git`.
- Docker: CLI invocation denied by host permissions.
- Dependencies: not successfully installed.
- Root semantic typecheck command: `npm run type-check` — exit 2; unresolved `react`, `react-dom/client`, `react/jsx-runtime` due missing dependencies.
- Clean install command attempted: `npm ci --ignore-scripts --no-audit --no-fund` — execution interrupted by host 60-second limit; no pass claimed.
- Production preflight: `npm run validate:production-preflight` — exit 1; 5 passed, 1 blocked (Node version).
- Root source validators: 19 exited 0 (see `validator-evidence.json`).
- Backend typecheck/build/tests: not run successfully because dependencies are unavailable.
- Mobile build/device tests: not run; Android/iOS toolchains and physical devices not available.
- Database/Redis/storage/provider operations: not run; no live staging endpoints or credentials supplied.
