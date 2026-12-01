# Architecture and route map

Frontend: existing Vite React SPA `src/App.tsx`, active `/business` route, `app/business/page.tsx`, shared `lib/auth.tsx` and `lib/api.ts`.

Backend: existing Express business inspection router at `/api/business`, reusing `InstitutionalPartner`, `InstitutionalMember`, `InstitutionalBranch`, canonical `Device`, `BusinessInspection`, `BusinessInspectionCase`, report artifact/PDF service, commercial entitlement mapping, `AuditLog`, notification outbox, and `aggregateDeviceHistory`.

New models: `BusinessCustomer`, `BusinessTransaction`, `BusinessQuotation` (schema reserved; secure approval not implemented), `BusinessInventoryItem`, `BusinessStockMovement`, in `backend/src/models/businessOperations.model.ts`.

New routes: `/customers`, `/transactions`, `/inventory/items`, `/inventory/items/:itemId/movements`, `/inventory/movements`, plus `/inspections/:inspectionId/device-history`. Existing branch/inspection/report/case routes retained.
