# SIMTRACE Performance Baseline Report

**Status:** BASELINE NOT MEASURED — BLOCKED

## Source/configuration review

- Monitoring dashboards exist for API, database and queue performance.
- Historical `PERFORMANCE_OPTIMIZATION.md` contains targets and older Next.js notes; it explicitly says those are historical and must not be treated as current Vite build measurements.
- k6 scripts were corrected to use mounted `/api/health` and authenticated `/api/devices` endpoints.
- k6 scripts require `SIMTRACE_LOAD_TEST_TARGET=staging`, `ALLOW_NON_PRODUCTION_LOAD_TEST=true`, explicit `API_BASE_URL`, a dedicated `API_AUTH_TOKEN`, HTTPS for non-local targets and no known production hostname.
- Maximum VU count is capped at 250 in these profiles.
- Proposed thresholds are p95 under 750 ms / 1,000 ms depending on profile, with error-rate limits of 2% / 5%. These are test thresholds, not measured results or approved business SLOs.

## Measurements not available

No browser RUM, Lighthouse, Web Vitals, API latency distribution, throughput, p95/p99, CPU/memory, database query latency, queue lag, mobile startup, memory/battery or network-recovery measurements were collected.

## Required staging baseline

Record application version, infrastructure shape, database size/indexes, cache state, test dataset, network region, VU profile and duration. Measure cold/warm page load, LCP, INP, CLS, API p50/p95/p99, throughput, error rate, CPU/memory, connection pool saturation, slow queries, queue lag and worker throughput. Establish expected traffic assumptions with the business owner before selecting target capacity.

## Decision

No capacity or performance claim is certified. Run controlled staging tests after dependency, database and environment blockers are closed.
