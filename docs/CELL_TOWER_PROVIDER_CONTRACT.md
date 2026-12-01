# Cell-Tower Provider Contract

The canonical backend no longer treats a bundled coordinate list as an authoritative tower database.

Providers implement:

- `lookup(query)` for organization-scoped tower observations/dataset records.
- `healthCheck()` for provider availability.

Each returned record identifies its `source` and may include MCC/MNC/LAC/Cell ID and coordinates. The application records provider provenance instead of presenting sample coordinates as live intelligence.

A provider adapter may later wrap an approved telecom, geospatial, or licensed cell-tower data source. Provider credentials belong in server-side environment/secret management, never in the web client.
