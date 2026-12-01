# Dependency restoration

## BLOCKED

Environment:
- Node: v22.16.0
- npm: 10.9.0
- Backend package engine: Node `20.x`
- Baseline `node_modules`: absent.

Attempted deterministic installation:
`cd backend && npm ci --ignore-scripts --no-audit --no-fund`

The command timed out after 120 seconds. No successful dependency installation is claimed. Lockfiles were preserved; no dependency versions were changed to bypass the failure.
