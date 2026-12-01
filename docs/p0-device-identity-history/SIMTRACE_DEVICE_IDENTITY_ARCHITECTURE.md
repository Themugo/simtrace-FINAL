# SIMTRACE Device Identity Architecture (P0)

```mermaid
flowchart TD
  D[Canonical Device record] --> I[Typed identifier observations]
  I --> H[Type-separated HMAC and masked display]
  I --> R{Identity resolution}
  R -->|Strong match| D
  R -->|Uncertain/conflict| Q[Reviewer adjudication queue]
  Q -->|Explicit link| D
  Q -->|Unresolved/rejected| U[Preserve unresolved/conflict]
  D --> L[Lost/stolen reports and recovery chronology]
  D --> B[Business inspections]
  D --> J[RepairJob encounters]
  D --> E[Existing DeviceEvidence and custody]
  B --> S[Immutable incident snapshot]
  B --> W[Warning presentation and acknowledgment]
  B --> V[Private verification receipt]
  J --> T[Role-filtered history projection]
  L --> T
  B --> T
  I --> T
  E --> T
```

Identity is held by `Device`; identifier observations carry typed provenance; RepairJob is an encounter; BusinessInspection is a time-specific verification; DeviceEvidence remains the evidence vault. A match never merges canonical devices automatically.
