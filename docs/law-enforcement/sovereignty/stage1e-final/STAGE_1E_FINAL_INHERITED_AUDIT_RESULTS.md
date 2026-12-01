# Inherited audit results

Discovered and executed all **41** `scripts/e2e/*.mjs` files dynamically.

- PASS: **33**
- Non-zero exit: **8**

A non-zero exit includes genuine failures and environment-blocked gates; it is not counted as a pass. Detailed per-script exit codes and captured output are in `STAGE_1E_FINAL_AUDIT_RESULTS.json`.

Key failures:
- Stage 0 foundation: 12/14; legacy canonical Device and LostDeviceReport references expected by older audit.
- Stage 1 static: 19/20; old canonical Device reference assertion.
- Phase 4 investigation: 32/34; old Device/LostDeviceReport refs.
- Stage 1C boundary: 7/8; seven global model registrations remain.
- Stage 1D foundation: 7/8; cross-database ObjectId and resolver-not-wired blockers.
- Stage 1D sovereignty smoke: Node cannot directly load `.ts` in this invocation (`ERR_UNKNOWN_FILE_EXTENSION`).
- Live staging gate: blocked without staging URL, web URL and authenticated token.
- Production certification preflight: 5 PASS, 1 BLOCKED because project declares Node 20.x while runtime is Node 22.16.0.

Other discovered audits exited zero. A zero exit from a static audit is not equivalent to browser, infrastructure or independent certification.
