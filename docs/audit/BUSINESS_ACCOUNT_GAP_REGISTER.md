# Business Account Gap Register

| Capability | Existing source | Status in checkpoint | Next required work |
|---|---|---|---|
| Organization identity | InstitutionalPartner / institutional routes | Reused | Verify with real organization accounts |
| Organization onboarding | POST `/api/institutional/partners` | Connected | Evidence upload/review E2E |
| Organization verification | Institutional evidence and admin review | Existing workflow linked | Certify review journey |
| Staff membership | InstitutionalMember | Connected | Add UI for scoped role/status management |
| Staff invitation | POST `/partners/:id/staff` | Connected; existing user ID required | Consider email resolution only after anti-enumeration review |
| Business device inspections | No dedicated active route found | Not connected | Design canonical inspection record/service/API |
| Business IMEI verification | No business-scoped endpoint found | Not connected | Add organization entitlement, rate limit, audit and privacy boundary |
| Inspection reports | No inspection source records found | Not connected | Implement after inspection lifecycle |
| Customers/transactions | No dedicated business route family found | Not connected | Define optional customer and transaction models |
| Branches | No dedicated branch model/route found | Not connected | Define branch membership scopes and authorization |
| Business alerts/cases | Institutional requests exist; no business device-risk queue | Partial | Add case lifecycle after inspection integration |
| Subscription/usage | Commercial APIs exist; organization linkage not established in inspected UI | Partial | Map entitlement to organization ID |
| Audit | Institutional audit endpoint exists | Linked to existing institutional workspace | Read-only Business screen integration and browser tests |
| Authentication/login/logout | Shared auth context | Reused | Browser E2E |
| Back/forward and deep links | SPA route registry and browser history | Added | Browser E2E |
