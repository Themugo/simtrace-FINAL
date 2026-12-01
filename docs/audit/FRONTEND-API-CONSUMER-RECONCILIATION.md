# SIMTRACE Frontend API Consumer Reconciliation

Static scan of API path literals in `src/`, `app/`, `components/`, `lib/` and `services/`. Some literals occur in examples or page content and are not necessarily executed requests; dynamic template strings are normalized for comparison where possible. The central `lib/api.ts` client is called out separately. This is a source-level comparison, not a runtime HTTP test.

## Summary

- Unique frontend API path literals: **95**
- Distinct path/file occurrences: **105**
- Central `lib/api.ts` client: **22** unique static endpoint paths, of which **2** (`/api/auth/login`, `/api/auth/me`) match active route declarations.
- Exact/pattern matches against active modular route declarations: **3**
- Paths sharing a mounted prefix but not declared by the active router: **11**
- Paths with no active route group: **81**

The current active backend router exposes 16 declarations across `/api/health`, `/api/auth`, `/api/live`, `/api/intelligence` and `/api/ai`. A matching prefix does not mean the specific endpoint exists.

## Consumer inventory

| Frontend API path | Consumer file(s) | Active backend status | Matching active declaration |
| --- | --- | --- | --- |
| /api | app/ecosystem/page.tsx; src/App.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/admin/config/device-fee | app/admin/devices/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/ads | app/advertise/page.tsx; lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/ads/${ad._id}/click | components/AdBanner.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/ads/${id}/stats | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/ads/${id}/status | app/admin/ads/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/ads/admin/all | app/admin/ads/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/ads/mine | app/my-campaigns/page.tsx; lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/ads/serve | components/AdBanner.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/ai/chat | lib/api.ts | ACTIVE PREFIX ONLY; PATH NOT DECLARED | — |
| /api/ai/explain-alert | lib/api.ts | ACTIVE PREFIX ONLY; PATH NOT DECLARED | — |
| /api/ai/imei-report | lib/api.ts | ACTIVE PREFIX ONLY; PATH NOT DECLARED | — |
| /api/ai/triage | lib/api.ts | ACTIVE PREFIX ONLY; PATH NOT DECLARED | — |
| /api/alerts${q | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/alerts/${id}/read | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/alerts/read-all | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/alerts/unread-count | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/audit-logs | app/admin/audit-logs/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/audit-logs/statistics | app/admin/audit-logs/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/auth/change-password | app/profile/page.tsx | ACTIVE PREFIX ONLY; PATH NOT DECLARED | — |
| /api/auth/login | lib/api.ts | MATCHES ACTIVE DECLARATION | POST /api/auth/login |
| /api/auth/me | lib/api.ts | MATCHES ACTIVE DECLARATION | GET /api/auth/me |
| /api/auth/refresh | lib/api.ts | ACTIVE PREFIX ONLY; PATH NOT DECLARED | — |
| /api/auth/register | lib/api.ts | ACTIVE PREFIX ONLY; PATH NOT DECLARED | — |
| /api/auth/resend-verification | lib/api.ts | ACTIVE PREFIX ONLY; PATH NOT DECLARED | — |
| /api/auth/update-profile | app/profile/page.tsx | ACTIVE PREFIX ONLY; PATH NOT DECLARED | — |
| /api/auth/verify/confirm | lib/api.ts | ACTIVE PREFIX ONLY; PATH NOT DECLARED | — |
| /api/auth/verify/send | lib/api.ts | ACTIVE PREFIX ONLY; PATH NOT DECLARED | — |
| /api/billing/device-limit | app/devices/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/billing/invoices | app/profile/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/billing/invoices/${invId}/download | services/billing.service.ts | NO ACTIVE ROUTE MODULE | — |
| /api/billing/invoices/inv-2026-001/download | services/billing.service.ts | NO ACTIVE ROUTE MODULE | — |
| /api/billing/invoices/inv-2026-002/download | services/billing.service.ts | NO ACTIVE ROUTE MODULE | — |
| /api/billing/mpesa-status/${checkoutId} | app/pricing/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/billing/revenue | app/admin/ads/page.tsx; app/admin/revenue/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/billing/subscription | app/pricing/page.tsx; app/profile/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/billing/upgrade-mpesa | app/pricing/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/billing/upgrade-stripe | app/pricing/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/blockchain/${imei}/history | app/blockchain-ledger/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/ceir/blacklist | app/scp/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/community/sightings | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/cross-border/requests | app/cross-border/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/cross-border/requests/pending | app/cross-border/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/devices | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/devices/${d._id}/evidence | app/evidence/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/devices/${id} | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/devices/${id}/lock | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/devices/${id}/unlock | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/devices/stats | app/community/page.tsx; lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/dna/collect | app/device-dna/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/dna/verify | app/device-dna/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/documents/download | services/storage.service.ts | NO ACTIVE ROUTE MODULE | — |
| /api/documents/secure-file | services/storage.service.ts | NO ACTIVE ROUTE MODULE | — |
| /api/financials/dashboard | app/financial-dashboard/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/health | lib/mobile/offlineCache.ts | MATCHES ACTIVE DECLARATION | GET /api/health |
| /api/imei/${imei} | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/imei/${imei}/history | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/imei/${imei}/status | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/imei/356938035643809 | app/status/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/imei/my-reports | app/reports/page.tsx; lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/imei/register | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/imei/report-stolen | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/insurance/claims | app/insurance/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/insurance/policies | app/insurance/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/law-enforcement-cases | app/law-enforcement/cases/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/notification-preferences | app/profile/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/partner/${id}/regenerate-key | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/partner/${id}/webhook | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/partner/${id}/webhook-test | lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/partner/${partner._id}/regenerate-key | app/telecom-portal/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/partner/admin/${id}/status | app/admin/ads/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/partner/admin/${id}/tier | app/admin/ads/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/partner/admin/all | app/admin/ads/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/partner/imei/bulk | app/law-enforcement/page.tsx; app/telecom-portal/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/partner/me | app/law-enforcement/page.tsx; app/telecom-portal/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/partner/register | app/telecom-portal/page.tsx; lib/api.ts | NO ACTIVE ROUTE MODULE | — |
| /api/police/dashboard/stats | app/police/dashboard/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/police/reports/recent | app/police/dashboard/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/push/subscribe | lib/mobile/pushNotifications.ts | NO ACTIVE ROUTE MODULE | — |
| /api/push/unsubscribe | lib/mobile/pushNotifications.ts | NO ACTIVE ROUTE MODULE | — |
| /api/recovery/cases | app/recovery-network/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/recovery/cases/my | app/recovery-network/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/telecom-analytics/fraud-patterns | app/telecom-analytics/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/telecom-analytics/overview | app/telecom-analytics/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/telecom-analytics/sim-swaps | app/telecom-analytics/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/telecom/activity/recent | app/telecom/dashboard/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/telecom/dashboard/stats | app/telecom/dashboard/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/track | app/status/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/v1/alerts/active | app/developer/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/v1/devices/IMEI86420912/track | services/apiGateway.service.ts | NO ACTIVE ROUTE MODULE | — |
| /api/v1/imei/check | app/developer/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/v1/imei/lookup | app/scp/page.tsx | NO ACTIVE ROUTE MODULE | — |
| /api/v1/intelligence/graph | services/apiGateway.service.ts | NO ACTIVE ROUTE MODULE | — |
| /api/v1/reports/generate | services/apiGateway.service.ts | NO ACTIVE ROUTE MODULE | — |
| /api/v1/telecom/blacklist | app/developer/page.tsx | NO ACTIVE ROUTE MODULE | — |

## Interpretation

1. The frontend currently references many legacy API contracts (devices, IMEI, billing, alerts, recovery, telecom, police, ads, partner, insurance, audit and profile flows) that are not mounted by the active modular router.
2. The legacy route files contain many corresponding handlers, but they are not reachable through the active server.
3. Do not bulk-mount legacy routes to make the frontend calls return something. First migrate each domain's auth policy, model/schema, service dependencies, request/response contract and tests.
4. Authentication lifecycle is the first migration domain. Device ownership/recovery and reporting should follow only after account/session authorization is in place.
5. Until route migrations are completed, these workflows must be described as unavailable/incomplete rather than production-ready.
