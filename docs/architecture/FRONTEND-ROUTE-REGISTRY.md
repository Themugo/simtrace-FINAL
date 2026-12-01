# SIMTRACE Frontend Route Registry

Source of truth: `src/App.tsx` `PageRouter`. Conditions below are the routes handled by the active Vite SPA router. They are source declarations, not browser-tested route confirmations.

| Route condition | Page component | Source module |
| --- | --- | --- |
| if (cleanPath === '/') { | HomePage | app/page |
| } else if (cleanPath === '/devices') { | DevicesPage | app/devices/page |
| } else if (cleanPath.startsWith('/devices/')) { | DeviceDetailPage | app/devices/[id]/page |
| } else if (cleanPath === '/imei') { | ImeiPage | app/imei/page |
| } else if (cleanPath === '/alerts') { | AlertsPage | app/alerts/page |
| } else if (cleanPath === '/report') { | ReportPage | app/report/page |
| } else if (cleanPath === '/reports') { | ReportsPage | app/reports/page |
| } else if (cleanPath === '/community') { | CommunityPage | app/community/page |
| } else if (cleanPath === '/pricing') { | PricingPage | app/pricing/page |
| } else if (cleanPath === '/login') { | LoginPage | app/login/page |
| } else if (cleanPath === '/register') { | RegisterPage | app/register/page |
| } else if (cleanPath === '/onboarding') { | OnboardingPage | app/onboarding/page |
| } else if (cleanPath === '/ai-assistant') { | AiAssistantPage | app/ai-assistant/page |
| } else if (cleanPath === '/dashboard') { | DashboardPage | app/dashboard/page |
| } else if (cleanPath === '/police' \|\| cleanPath === '/police/dashboard') { | PoliceDashboard | app/police/dashboard/page |
| } else if (cleanPath === '/law-enforcement') { | LawEnforcementPage | app/law-enforcement/page |
| } else if (cleanPath === '/law-enforcement/cases') { | LawEnforcementCasesPage | app/law-enforcement/cases/page |
| } else if (cleanPath === '/evidence') { | EvidencePage | app/evidence/page |
| } else if (cleanPath === '/blockchain-ledger') { | BlockchainLedgerPage | app/blockchain-ledger/page |
| } else if (cleanPath === '/telecom' \|\| cleanPath === '/telecom/dashboard') { | TelecomDashboardPage | app/telecom/dashboard/page |
| } else if (cleanPath === '/recovery-network') { | RecoveryNetworkPage | app/recovery-network/page |
| } else if (cleanPath === '/marketplace' \|\| cleanPath === '/commercial' \|\| cleanPath === '/partner') { | MarketplacePage | app/marketplace/page |
| } else if (cleanPath === '/financial-dashboard') { | FinancialDashboardPage | app/financial-dashboard/page |
| } else if (cleanPath === '/insurance') { | InsurancePage | app/insurance/page |
| } else if (cleanPath === '/developer' \|\| cleanPath === '/api-docs') { | DeveloperPlatformPage | app/developer/page |
| } else if (cleanPath === '/operations' \|\| cleanPath === '/ops' \|\| cleanPath === '/status') { | OperationalExcellencePage | app/operations/page |
| } else if (cleanPath === '/enterprise' \|\| cleanPath === '/zerotrust' \|\| cleanPath === '/governance') { | EnterpriseExcellencePage | app/enterprise/page |
| } else if (cleanPath === '/docs' \|\| cleanPath === '/kb' \|\| cleanPath === '/help') { | DocsPage | app/docs/page |
| } else if (cleanPath === '/ecosystem' \|\| cleanPath === '/architecture') { | EcosystemPage | app/ecosystem/page |
| } else if (cleanPath === '/global-ecosystem' \|\| cleanPath === '/command-center' \|\| cleanPath === '/federation') { | GlobalEcosystemPage | app/global-ecosystem/page |
| } else if (cleanPath === '/trust-platform' \|\| cleanPath === '/trust' \|\| cleanPath === '/passport' \|\| cleanPath === '/reputation') { | TrustPlatformPage | app/trust-platform/page |
| } else if (cleanPath === '/dpi-platform' \|\| cleanPath === '/dpi' \|\| cleanPath === '/registry' \|\| cleanPath === '/public-infrastructure') { | DPIPlatformPage | app/dpi-platform/page |
| } else if (cleanPath === '/law-enforcement-compliance' \|\| cleanPath === '/evidence-compliance' \|\| cleanPath === '/residency-compliance') { | LawEnforcementCompliancePage | app/law-enforcement-compliance/page |
| } else if (cleanPath === '/stos' \|\| cleanPath === '/operating-system' \|\| cleanPath === '/stos-kernel') { | STOSPage | app/stos/page |
| } else if (cleanPath === '/scp' \|\| cleanPath === '/cloud-platform' \|\| cleanPath === '/control-plane' \|\| cleanPath === '/provisioning') { | SCPPage | app/scp/page |
| } else if (cleanPath === '/secp' \|\| cleanPath === '/enterprise-company' \|\| cleanPath === '/secp-platform' \|\| cleanPath === '/company-ops') { | SECPPage | app/secp/page |
| } else if (cleanPath === '/ecosystem-platform' \|\| cleanPath === '/digital-ecosystem' \|\| cleanPath === '/platform-economy') { | EcosystemPlatformPage | app/ecosystem-platform/page |
| } else if (cleanPath === '/corporation' \|\| cleanPath === '/simtrace-corp' \|\| cleanPath === '/company' \|\| cleanPath === '/corporate') { | SimTraceCorporationPage | app/corporation/page |
| } else if (cleanPath === '/world' \|\| cleanPath === '/simtrace-world' \|\| cleanPath === '/world-platform' \|\| cleanPath === '/universal-platform') { | SimTraceWorldPage | app/world/page |
| } else if (cleanPath === '/operations/live') { | LiveOperationsPage | app/operations/live/page |
| } else if (cleanPath === '/intelligence/graph') { | IntelligenceGraphPage | app/intelligence/graph/page |
| } else if (cleanPath.startsWith('/intelligence/entity/')) { | EntityDetailPage | app/intelligence/entity/[id]/page |
| } else if (cleanPath === '/ai-center') { | AiCenterPage | app/ai-center/page |
| } else if (cleanPath === '/admin/users') { | AdminUsersPage | app/admin/users/page |
| } else if (cleanPath.startsWith('/cases/') && cleanPath.includes('/reports')) { | CaseReportsWorkspacePage | app/cases/[id]/reports/page |
| } else if (cleanPath.startsWith('/evidence/')) { | EvidenceDetailPage | app/evidence/[id]/page |
| } else if (cleanPath === '/compliance' \|\| cleanPath === '/compliance/dashboard') { | ComplianceDashboardPage | app/compliance/dashboard/page |
| } else if (cleanPath === '/compliance/audits') { | ComplianceAuditsPage | app/compliance/audits/page |
| } else if (cleanPath === '/trust-center') { | TrustCenterPage | app/trust-center/page |
| } else if (cleanPath === '/organization') { | CustomerOrganizationPage | app/organization/page |
| } else if (cleanPath === '/admin/platform') { | AdminPlatformControlPage | app/admin/platform/page |
| } else if (cleanPath === '/admin/devops') { | AdminDevOpsPage | app/admin/devops/page |
| } else if (cleanPath === '/developers') { | DeveloperPortalPage | app/developers/page |
| } else if (cleanPath === '/field') { | FieldOperationsPage | app/field/page |
| } else if (cleanPath === '/admin/customer-success') { | AdminCustomerSuccessPage | app/admin/customer-success/page |
| } else if (cleanPath === '/admin/business') { | AdminBusinessPage | app/admin/business/page |
| } else if (cleanPath === '/partners') { | PartnersPortalPage | app/partners/page |
| } else if (cleanPath === '/copilot') { | InvestigatorAICopilotPage | app/copilot/page |
| } else if (cleanPath === '/geoint') { | GeointDashboardPage | app/geoint/page |
| } else if (cleanPath === '/operations/map') { | OperationalMapPage | app/operations/map/page |
| } else if (cleanPath === '/executive') { | ExecutiveDashboardPage | app/executive/page |
| } else if (cleanPath === '/analytics') { | CustomReportBuilderPage | app/analytics/page |
| } else if (cleanPath === '/collaboration') { | CollaborationPortalPage | app/collaboration/page |
| } else if (cleanPath === '/guardian') { | GuardianPortalPage | app/guardian/page |

## Page files not currently registered in the SPA

These `app/**/page.tsx` files exist but are not imported by `src/App.tsx`. Some may be intentionally internal or superseded; none should be assumed live until product ownership is confirmed.

- `app/admin/ads/page.tsx`
- `app/admin/audit-logs/page.tsx`
- `app/admin/design-system/page.tsx`
- `app/admin/devices/page.tsx`
- `app/admin/page.tsx`
- `app/admin/revenue/page.tsx`
- `app/advertise/page.tsx`
- `app/capabilities/page.tsx`
- `app/communications/page.tsx`
- `app/compliance/page.tsx`
- `app/cross-border/page.tsx`
- `app/design-system/page.tsx`
- `app/developer/forensic-sdk/page.tsx`
- `app/device-dna/page.tsx`
- `app/download/page.tsx`
- `app/forgot-password/page.tsx`
- `app/my-campaigns/page.tsx`
- `app/profile/page.tsx`
- `app/remote-lock/page.tsx`
- `app/reset-password/page.tsx`
- `app/sdk/page.tsx`
- `app/status/page.tsx`
- `app/telecom-analytics/page.tsx`
- `app/telecom-portal/page.tsx`
- `app/verify-email/page.tsx`

## Notes

- `/developers` duplicate routing was corrected in this Phase 0 working copy.
- The route table is manually maintained; a future phase should replace it with a single typed route registry or a supported router only after preserving all current aliases and page behavior.
- Dynamic route handling currently uses `startsWith` checks. Parameter parsing is delegated to a compatibility shim and needs E2E verification.
