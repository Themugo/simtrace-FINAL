# SIMTRACE Load and Stress Test Report

**Status:** NOT EXECUTED — k6 unavailable and no staging target supplied

## Safety improvements

- Removed stale `/api/imei/check` target.
- Required explicit staging target and opt-in flag.
- Required a dedicated synthetic test account token.
- Required explicit target URL.
- Required HTTPS for remote targets.
- Rejected known SIMTRACE production hostnames.
- Capped each profile at 250 VUs.
- Limited exercised endpoints to health and authenticated device listing; expand the profile only after a synthetic workload and route-specific data plan are approved.

## Execution blocker

The k6 binary was not installed in the environment. No isolated staging endpoint, synthetic account token, approved test window or capacity assumptions were provided. No load, stress, spike, soak or recovery test was executed.

## Required execution

1. Provision isolated staging with the same topology and resource limits as the proposed production environment.
2. Create synthetic tenant/user/device data and a dedicated short-lived test token.
3. Obtain written approval for the test window and maximum load.
4. Run baseline, expected peak, gradual ramp, spike, soak and recovery profiles.
5. Capture k6 JSON output, p50/p95/p99, throughput, errors, resource graphs and DB/queue metrics.
6. Re-run after any performance optimization and compare with the baseline.

Never point these scripts at production customer data or a production provider.
