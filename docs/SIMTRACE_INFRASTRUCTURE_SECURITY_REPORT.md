# SIMTRACE Infrastructure Security Report

## Changes made

- Production Compose now passes a least-privilege MongoDB application URI assembled from a dedicated app user and URL-safe password.
- Mongo init script creates only `readWrite` on the `simtrace` database.
- Mongo healthcheck authenticates using the app identity, preventing backend startup from racing database bootstrap.
- Mongo root credentials remain bootstrap-only and are not passed to the backend service.
- Production Compose requires `POSTGRES_URL` with TLS and sets a bounded `TRUST_PROXY_HOPS` value.
- Backend startup checks PostgreSQL connectivity before accepting traffic.
- GitHub CI now calls a security workflow that runs full dependency audits, Gitleaks and CodeQL; production frontend deployment waits for the security job.

## Not verified

No Docker engine, registry, cloud account, IAM, secret manager, TLS certificate, DNS, storage bucket, production network, WAF, firewall, container scanner or remote infrastructure access was available. Compose and workflow YAML parsed successfully, but containers were not built or started.

## Outstanding controls

- Verify production network segmentation and database exposure.
- Use a dedicated PostgreSQL runtime role with least privileges and TLS verification.
- Provision secrets in an approved secret manager and rotate bootstrap secrets.
- Existing Mongo volumes do not re-run init scripts; provision the app user manually and verify roles before changing the app connection URI.
- Verify actual proxy hop count and overwrite/append behavior for forwarded headers.
- Configure distributed rate limiting if more than one backend replica is deployed; current active global/auth limiters use process-local memory stores.
- Add and test a frontend CSP after documenting Stripe, map, API and socket origins.
- Run container image and infrastructure-as-code scans in CI/staging.
