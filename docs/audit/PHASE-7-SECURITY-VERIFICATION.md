# SIMTRACE Phase 7 — Security verification

**Result: SOURCE REVIEW AND LOCAL PROTOCOL SIMULATIONS ONLY; LIVE SECURITY CERTIFICATION BLOCKED.**

## Controls implemented and source-reviewed

- S3 credentials are read server-side and are not returned to the browser.
- Bucket/object paths are server-generated; object keys reject traversal segments.
- Presigned upload URLs expire after five minutes; download URLs are capped at 60 seconds.
- Upload Content-Type is bound into the SigV4 signature.
- Evidence retrieval, integrity verification and deletion use authenticated server-side SigV4 requests.
- SHA-256, exact byte count and PDF/JPEG/PNG/WebP magic bytes are checked before scanning/availability.
- ClamAV receives a private storage stream over its TCP INSTREAM protocol; scanner errors are fail-closed.
- Only exact `stream: OK` is considered clean; malware detection remains rejected.
- Scanner version, timestamp, signature, correlation ID, failure reason and retry count are persisted.
- Reviewer rescan and legal-hold controls are role-restricted to admin/super_admin.
- Legal hold cannot be applied after an atomic retention claim.
- Retention claim updates both the device-level lock and evidence status inside a transaction. Dispute creation must acquire the same device record without a retention claim, serializing the competing operation.
- Failed retention leaves evidence unavailable and the device lock retained for manual reconciliation.
- Production S3 endpoint must use HTTPS.
- Local MinIO bucket initialization sets anonymous access to none.

## Executed checks

- S3 adapter protocol simulation: private PUT URL, authenticated GET verification, size/hash/MIME checks, signed download URL, streaming retrieval, write/read/delete health probe and deletion passed.
- ClamAV protocol simulation: PING, VERSION, clean INSTREAM result, EICAR FOUND result and health check passed.
- TypeScript/TSX syntax transpilation for changed files passed.
- Docker Compose YAML parsed successfully.

## Not executed

- Real AWS/MinIO bucket policy, credential scoping, HTTPS/TLS, CORS or public-access-block verification.
- Real ClamAV daemon signature database, scanner update and timeout/load behavior.
- MongoDB replica-set transaction conflict, retention-vs-legal-hold, retention-vs-dispute concurrency tests.
- Browser authorization/IDOR tests, cross-account tests, expired signed URL tests and production security tests.

## Security risks requiring closure

- Configure storage-level upload size enforcement (presigned POST content-length range or controlled proxy) to prevent oversized temporary uploads before completion validation.
- Configure private bucket, encryption at rest, versioning/object lock where required, service IAM policy, access logs and secret rotation.
- Restrict ClamAV network access and keep signature databases updated.
- Run concurrency and authorization suites against a real replica set and real providers before enabling production evidence intake.
- Retain independent custody checkpoints outside the primary MongoDB trust boundary; a database administrator able to rewrite both event rows and evidence head can defeat an application-only hash chain.

No claim of production certification, complete malware detection, capture authenticity or legal admissibility is made.
