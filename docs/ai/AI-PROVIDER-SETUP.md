# AI provider setup and activation gate

The current release runs the deterministic SIMTRACE rules engine only. External AI is intentionally disabled; no API key or provider credential is required.

Before implementing or enabling a vendor adapter, require:

1. Documented provider and model identity, version and permitted use.
2. Signed data-processing terms and approved controller/processor responsibilities.
3. Explicit approved data categories and lawful processing basis.
4. A reviewed redaction/minimisation policy for prompts and outputs.
5. Provider retention, training-use and deletion terms.
6. Server-side secret storage and rotation.
7. Provider allowlisting and environment separation.
8. Timeout, retry, idempotency, usage and cost limits.
9. Prompt-injection and malicious-output tests.
10. Independent sandbox certification and release approval.

`AIProviderRegistry.status()` exposes the current disabled state. `assertExternalProcessingAllowed()` fails closed. Do not change this gate merely by adding an API key. A reviewed provider adapter and governance approval are required.
