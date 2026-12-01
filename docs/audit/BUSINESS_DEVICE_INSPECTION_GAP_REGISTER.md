# Business Device Inspection — Gap Register

| Capability | Status | Notes |
|---|---|---|
| Organization-scoped inspection creation | Implemented in source | Requires current verified active business and membership permission |
| IMEI validation, HMAC and masking | Implemented in source | Existing device identifier service reused |
| Internal device-record verification | Implemented in source | No external registry guarantee |
| Result classifications | Implemented in source | Lost, stolen, suspicious, disputed, restricted, incomplete, no adverse record |
| Inspection history and details | Implemented in source | Organization-scoped queries |
| Idempotent usage ledger | Implemented in source | Unique organization/inspection/idempotency key |
| Daily operational cap | Implemented in source | `BUSINESS_INSPECTION_DAILY_LIMIT`, default 20 |
| Subscription plan/billing entitlement | Blocked | Existing commercial subsystem is PostgreSQL; institutional organization is MongoDB; no verified organization identity bridge |
| Inspection cases | Implemented in source | Flagged checks auto-create cases; case list and updates are scoped |
| Notifications | Outbox enqueue implemented | Actual channel delivery and acknowledgement not verified |
| Report snapshot generation | Implemented in source | Private MongoDB report snapshot |
| Browser Print / Save as PDF | Implemented in UI | Server-generated PDF and private PDF object storage not implemented |
| Branch management and branch scopes | Not implemented | No canonical branch model/authorization found |
| Camera scanning | Not implemented | Manual IMEI entry is implemented |
| Full customer/transaction service | Not implemented | Optional reference fields only |
| Full TypeScript/build/browser/database certification | Blocked / not run | Dependencies and MongoDB test infrastructure unavailable in this environment |
