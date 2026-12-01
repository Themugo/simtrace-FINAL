# INFRA-07 — Security, Observability & Operational Telemetry

## Objective
Harden the SimTrace production boundary after INFRA-06 by adding protected operational telemetry, deterministic request metrics, production secret requirements, and automated security-boundary validation.

## Delivered
- Prometheus-compatible application metrics using `prom-client`.
- Request count and latency metrics with method/route/status labels.
- Node/process default metrics under the `simtrace_` namespace.
- Protected `/api/metrics` endpoint using a production-only bearer token.
- Constant-time token comparison.
- `METRICS_TOKEN` required in production and documented in `.env.example`.
- Metrics middleware placed before API routing so successful and failed API responses are measured.
- Static validation for console logging, runtime secret assignment, active Mongo/Mongoose persistence references, and required INFRA-07 assets.

## Security rules
- Never expose `/api/metrics` publicly without the bearer token in production.
- Do not put authorization tokens, database URLs, passwords, SIM/device identifiers, subscriber data, or evidence contents into metrics labels.
- Keep tenant-sensitive data out of metric labels to prevent high-cardinality leakage.
- Use infrastructure-level authentication/network policy around Prometheus/Grafana in addition to the application token where available.

## Staging acceptance
1. Run Node 22.x and install from committed lockfiles.
2. Set a random `METRICS_TOKEN` of at least 16 characters.
3. Start the production build.
4. Confirm `/api/metrics` returns 404 without a valid token.
5. Confirm `/api/metrics` returns Prometheus text with the valid bearer token.
6. Generate test requests and confirm `simtrace_http_requests_total` increases.
7. Confirm latency samples appear in `simtrace_http_request_duration_seconds`.
8. Confirm logs contain request IDs but no credentials or request bodies.
9. Run `scripts/infra07/validate-security-observability.mjs`.

## Non-goals
- No new intelligence capabilities.
- No covert interception or surveillance capability.
- No Sentinel integration.
- No replacement of the INFRA-06 staging certification gate.
