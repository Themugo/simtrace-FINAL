# SIMTRACE Device Lifecycle Sequence (P0)

```mermaid
sequenceDiagram
  participant Staff as Repair staff
  participant UI as Repairer workspace
  participant API as SIMTRACE API
  participant Device as Canonical Device
  participant Inspect as BusinessInspection
  participant Report as LostDeviceReport
  participant Receipt as Receipt/Acknowledgment store
  Staff->>UI: Scan or enter identifier
  UI->>API: Create typed observation
  API->>Device: Resolve strong existing identifier
  Device-->>API: Match / no match
  API-->>UI: Resolved / unresolved / conflict
  UI->>API: Create repair encounter
  API->>Inspect: Run authorized inspection
  Inspect->>Device: Read current internal status
  Inspect->>Report: Read incident chronology
  Report-->>Inspect: Time-scoped incident records
  Inspect-->>UI: Result and limitations
  UI->>API: Record warning presented
  UI->>API: Submit staff acknowledgment
  API->>Receipt: Persist acknowledgment and receipt
  UI->>API: Retrieve authorized history/receipt
  API-->>UI: Branch-scoped timeline and receipt
```

No private owner location or unrelated customer information is part of the repairer projection.
