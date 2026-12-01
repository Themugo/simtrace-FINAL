# Canonical Reference Test Results

Status: **TESTS AUTHORED — EXECUTION BLOCKED**

Added unit tests for opaque token format, signature validity, tampering, wrong signing key, expiry and purpose/attribute allowlisting. Vitest could not be run because dependencies are not installed and `npm ci` timed out. A dependency-free Node TypeScript-strip smoke run executed the reference behavior: signature verification, tamper rejection, approved request acceptance and unauthorized purpose/attribute rejection passed. The full Vitest suite remains unexecuted.
