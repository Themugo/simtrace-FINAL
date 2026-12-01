# Business API contracts added in this phase

All routes are mounted under the existing authenticated `/api/business` router and require the existing organization header/context.

- `GET/POST /suppliers`
- `GET/POST /purchase-orders`
- `POST /purchase-orders/:orderId/submit`
- `POST /purchase-orders/:orderId/approve`
- `POST /purchase-orders/:orderId/mark-sent`
- `POST /purchase-orders/:orderId/receive`
- `GET/POST /stock-transfers`
- `POST /stock-transfers/:transferId/submit`
- `POST /stock-transfers/:transferId/approve`
- `POST /stock-transfers/:transferId/dispatch`
- `POST /stock-transfers/:transferId/receive`

Repairer report integration:
- `GET /api/repairer/audit-feed`
- `GET /api/repairer/reports`
- `POST /api/repairer/repair-jobs/:jobId/reports`
- `GET /api/repairer/reports/:reportId/download`

These contracts are source-inspected only. Runtime response schemas and status codes must be confirmed in staging. The `mark-sent` endpoint is an internal staff event, not supplier confirmation.
