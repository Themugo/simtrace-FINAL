# Canonical Device and Incident Integration Contract

Status: **CONTRACT UTILITY IMPLEMENTED — NOT WIRED TO INVESTIGATION SERVICES**

Added signed opaque-reference issuance/verification using HMAC-SHA256, 256-bit random non-semantic reference tokens, expiry checks, source system/version provenance, restricted classification, bounded approved attributes, case/officer/assignment context and explicit resolution status types. Owner identity and location are excluded from the attribute allowlist.

The investigation case schema and service still depend on `ObjectId` references to provider-side `LostDeviceReport` and `Device`. This is a known blocker. No resolver adapter, revocation feed, source-side authorization, or migration has been completed.
