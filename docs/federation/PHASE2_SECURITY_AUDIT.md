# Phase 2 security audit

Static checks cover participant ownership, key private-material exclusion, Ed25519 signature verification, expiry, digest checks, idempotency, bounded retry, owner-only device search, pending-before-dispatch semantics, provider/authority separation and route mounting.

Not certified: semantic TypeScript compilation, penetration testing, database-backed tenant-isolation tests, concurrency/race testing, KMS custody, key ceremony, worker security, webhook SSRF protection, rate-limit tuning, browser authorization tests, and Authority Data Plane integration. Production security certification is therefore **not granted**.
