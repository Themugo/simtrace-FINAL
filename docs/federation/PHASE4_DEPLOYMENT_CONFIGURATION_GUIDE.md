# Phase 4 Deployment and Configuration Guide

## Current safe state

Deploy only to a non-production environment until all release gates pass. Keep KMS provider unconfigured (fail-closed), do not issue production resource credentials, do not start an outbound worker with an unapproved transport, keep federated dispatch disabled, and keep Authority Data Plane access disabled.

## Required configuration categories

- Database connection and Mongoose index management.
- KMS provider name, workload identity and provider key policy (provider-specific; not supplied here).
- Resource mTLS trust bundle, certificate issuer and revocation source.
- Hardware attestation provider configuration.
- Queue connection, worker identity and outbound transport allowlist.
- Per-participant webhook secrets in a managed secret store, with rotation policy.
- Authoritative consent/legal/case integration endpoints and trust configuration.
- Telecom and insurance sandbox credentials, stored in a secret manager.

Do not put secrets in `.env` committed to source control. Use deployment secret management and workload identity. Do not set `FEDERATION_KMS_PROVIDER` to a provider name until its adapter exists and has passed provider tests; the current code deliberately rejects unsupported values.
