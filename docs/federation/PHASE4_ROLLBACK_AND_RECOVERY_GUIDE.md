# Phase 4 Rollback and Recovery Guide

1. Keep production federation signing, dispatch and partner operations disabled until release approval.
2. Deploy source changes first to isolated staging with database backups and a tested restore point.
3. For application rollback, restore the previous Phase 3 application artifact; preserve additive Phase 4 metadata records for forensic review.
4. Do not drop new collections or indexes during rollback unless a reviewed data-retention plan authorizes it.
5. If credentials are suspected compromised, revoke the resource identity/key at the provider, disable the participant/resource record, invalidate associated sessions/certificates and preserve audit evidence.
6. If queue delivery is unhealthy, stop worker acquisition, retain pending/dead-letter records, recover expired leases only after worker ownership is confirmed, then resume with a bounded batch.
7. If webhook signing material is compromised, rotate the secret through the managed secret store and enforce a short overlap window; reject old signatures after the overlap expires.
8. If search authorization is uncertain or the authoritative source is unavailable, stop planning/dispatch and require fresh authorization verification.
9. Law-enforcement access must be disabled through the independent Authority Data Plane control plane; never use provider API route mounting as an emergency workaround.
10. Record operator, reason, timestamp, affected participant/resources and recovery decision in an immutable audit trail.

A production rollback rehearsal has not been run for this checkpoint.
