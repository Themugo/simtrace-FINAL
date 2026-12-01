import React, { useState, useEffect, Suspense, lazy } from 'react';
import { AuthProvider } from '../lib/auth';
import { ToastProvider } from '../components/ToastProvider';
import Nav from '../components/Nav';
import { ErrorBoundary, SkeletonCard } from '../components/ui';
import '../app/globals.css';

type PageModule = { default: React.ComponentType<any> };
/** Lazy route with a not-found fallback if the chunk fails to load. */
const lazyPage = (load: () => Promise<{ default: unknown }>) =>
  lazy(() => (load() as Promise<PageModule>).catch(() => import('../app/not-found') as Promise<PageModule>));

// Lazy load pages for fast initial load
const HomePage = lazy(() => import('../app/page'));
const DevicesPage = lazy(() => import('../app/devices/page'));
const RecoveryPage = lazyPage(() => import('../app/recovery/page'));
const LocationPage = lazyPage(() => import('../app/location/page'));
const DeviceDetailPage = lazy(() => import('../app/devices/[id]/page'));
const DeviceEnrollPage = lazyPage(() => import('../app/devices/enroll/page'));
const DeviceSecurityPage = lazyPage(() => import('../app/devices/security/page'));
const OrganizationDevicesPage = lazyPage(() => import('../app/organization/devices/page'));
const AdminEnrollmentPage = lazyPage(() => import('../app/admin/enrollment/page'));
const ImeiPage = lazyPage(() => import('../app/imei/page'));
const AlertsPage = lazyPage(() => import('../app/alerts/page'));
const ReportsPage = lazyPage(() => import('../app/reports/page'));
const CommunityPage = lazyPage(() => import('../app/community/page'));
const PricingPage = lazyPage(() => import('../app/pricing/page'));
const LoginPage = lazyPage(() => import('../app/login/page'));
const ProfilePage = lazyPage(() => import('../app/profile/page'));
const RegisterPage = lazyPage(() => import('../app/register/page'));
const OnboardingPage = lazyPage(() => import('../app/onboarding/page'));
const AiAssistantPage = lazyPage(() => import('../app/ai-assistant/page'));
const DashboardPage = lazyPage(() => import('../app/dashboard/page'));
const PersonalPortalPage = lazyPage(() => import('../app/personal/page'));
const PersonalPreferencesPage = lazyPage(() => import('../app/personal/preferences/page'));
const PersonalEmergencyPage = lazyPage(() => import('../app/personal/emergency/page'));
const PersonalFamilyPage = lazyPage(() => import('../app/guardian/page'));
const PersonalLocationPage = lazyPage(() => import('../app/location/page'));
const PersonalActivityPage = lazyPage(() => import('../app/alerts/page'));
const PersonalSecurityPage = lazyPage(() => import('../app/profile/page'));
const OwnerRecoveryCentrePage = lazyPage(() => import('../app/personal/recovery/page'));
const PoliceDashboard = lazyPage(() => import('../app/police/dashboard/page'));
const LawEnforcementPage = lazyPage(() => import('../app/law-enforcement/page'));
const LawEnforcementCasesPage = lazyPage(() => import('../app/law-enforcement/cases/page'));
const FieldOperationsPage = lazyPage(() => import('../app/field/page'));
const EvidencePage = lazyPage(() => import('../app/evidence/page'));
const BlockchainLedgerPage = lazyPage(() => import('../app/blockchain-ledger/page'));
const RecoveryNetworkPage = lazyPage(() => import('../app/recovery-network/page'));
const MarketplacePage = lazyPage(() => import('../app/marketplace/page'));
const FinancialDashboardPage = lazyPage(() => import('../app/financial-dashboard/page'));
const InsurancePage = lazyPage(() => import('../app/insurance/page'));
const InsuranceOperationsPage = lazyPage(() => import('../app/institutional/insurance/detection/page'));
const DeveloperPlatformPage = lazyPage(() => import('../app/developer/page'));
const OperationalExcellencePage = lazyPage(() => import('../app/operations/page'));
const EnterpriseExcellencePage = lazyPage(() => import('../app/enterprise/page'));
const DocsPage = lazyPage(() => import('../app/docs/page'));
const EcosystemPage = lazyPage(() => import('../app/ecosystem/page'));
const GlobalEcosystemPage = lazyPage(() => import('../app/global-ecosystem/page'));
const TrustPlatformPage = lazyPage(() => import('../app/trust-platform/page'));
const DPIPlatformPage = lazyPage(() => import('../app/dpi-platform/page'));
const LawEnforcementCompliancePage = lazyPage(() => import('../app/law-enforcement-compliance/page'));
const STOSPage = lazyPage(() => import('../app/stos/page'));
const SCPPage = lazyPage(() => import('../app/scp/page'));
const SECPPage = lazyPage(() => import('../app/secp/page'));
const EcosystemPlatformPage = lazyPage(() => import('../app/ecosystem-platform/page'));
const SimTraceCorporationPage = lazyPage(() => import('../app/corporation/page'));
const SimTraceWorldPage = lazyPage(() => import('../app/world/page'));
const LiveOperationsPage = lazyPage(() => import('../app/operations/live/page'));
const IntelligenceGraphPage = lazyPage(() => import('../app/intelligence/graph/page'));
const EntityDetailPage = lazyPage(() => import('../app/intelligence/entity/[id]/page'));
const AiCenterPage = lazyPage(() => import('../app/ai-center/page'));
const AIGovernancePage = lazyPage(() => import('../app/admin/ai-governance/page'));
const AdminUsersPage = lazyPage(() => import('../app/admin/users/page'));
const AdminConsolePage = lazyPage(() => import('../app/admin/page'));
const AdminCommercialPage = lazyPage(() => import('../app/admin/commercial/page'));
const AdminRevenuePage = lazyPage(() => import('../app/admin/revenue/page'));
const AdminDevicesPage = lazyPage(() => import('../app/admin/devices/page'));
const AdminRecoveryPage = lazyPage(() => import('../app/admin/recovery/page'));
const AdminNotificationsPage = lazyPage(() => import('../app/admin/notifications/page'));
const AdminSafeguardingPage = lazyPage(() => import('../app/admin/safeguarding/page'));
const AdminLocationPage = lazyPage(() => import('../app/admin/location/page'));
const CaseReportsWorkspacePage = lazyPage(() => import('../app/cases/[id]/reports/page'));
const EvidenceDetailPage = lazyPage(() => import('../app/evidence/[id]/page'));
const ComplianceDashboardPage = lazy(() => import('../app/compliance/dashboard/page').catch(() => import('../app/compliance/page').catch(() => import('../app/not-found'))));
const ComplianceAuditsPage = lazyPage(() => import('../app/compliance/audits/page'));
const TrustCenterPage = lazyPage(() => import('../app/trust-center/page'));
const BusinessWorkstationPage = lazyPage(() => import('../app/business/page'));
const PhoneRepairerPage = lazyPage(() => import('../app/repairer/page'));
const AdminPlatformControlPage = lazyPage(() => import('../app/admin/platform/page'));
const AdminDevOpsPage = lazyPage(() => import('../app/admin/devops/page'));
const DeveloperPortalPage = lazyPage(() => import('../app/developers/page'));
const AdminCustomerSuccessPage = lazyPage(() => import('../app/admin/customer-success/page'));
const AdminBusinessPage = lazyPage(() => import('../app/admin/business/page'));
const InstitutionalPortalPage = lazyPage(() => import('../app/institutional/page'));
const InstitutionalGovernancePage = lazyPage(() => import('../app/admin/institutions/page'));
const InvestigatorAICopilotPage = lazyPage(() => import('../app/copilot/page'));
const GeointDashboardPage = lazyPage(() => import('../app/geoint/page'));
const OperationalMapPage = lazyPage(() => import('../app/operations/map/page'));
const ExecutiveDashboardPage = lazyPage(() => import('../app/executive/page'));
const CustomReportBuilderPage = lazyPage(() => import('../app/analytics/page'));
const CollaborationPortalPage = lazyPage(() => import('../app/collaboration/page'));
const GuardianPortalPage = lazyPage(() => import('../app/guardian/page'));
const TelecomDashboardPage = lazyPage(() => import('../app/telecom/dashboard/page'));
const NotFoundPage = lazy(() => import('../app/not-found'));

import CustomerSuccessWidget from '../components/CustomerSuccessWidget';

function PageRouter() {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('simtrace:navigate', handlePopState);
    return () => { window.removeEventListener('popstate', handlePopState); window.removeEventListener('simtrace:navigate', handlePopState); };
  }, []);

  const cleanPath = pathname.replace(/\/$/, '') || '/';

  // Match route
  let PageComponent: React.ComponentType<any> = NotFoundPage;

  if (cleanPath === '/admin') {
    PageComponent = AdminConsolePage;
  } else if (cleanPath === '/admin/commercial') {
    PageComponent = AdminCommercialPage;
  } else if (cleanPath === '/admin/revenue') {
    PageComponent = AdminRevenuePage;
  } else if (cleanPath === '/') {
    PageComponent = HomePage;
  } else if (cleanPath === '/devices') {
    PageComponent = DevicesPage;
  } else if (cleanPath === '/recovery') {
    PageComponent = RecoveryPage;
  } else if (cleanPath === '/location') {
    PageComponent = LocationPage;
  } else if (cleanPath === '/admin/devices') {
    PageComponent = AdminDevicesPage;
  } else if (cleanPath === '/admin/recovery') {
    PageComponent = AdminRecoveryPage;
  } else if (cleanPath === '/admin/notifications') {
    PageComponent = AdminNotificationsPage;
  } else if (cleanPath === '/admin/safeguarding') {
    PageComponent = AdminSafeguardingPage;
  } else if (cleanPath === '/admin/location') {
    PageComponent = AdminLocationPage;
  } else if (cleanPath === '/devices/enroll') {
    PageComponent = DeviceEnrollPage;
  } else if (cleanPath === '/devices/security' || cleanPath === '/personal/device-security') {
    PageComponent = DeviceSecurityPage;
  } else if (cleanPath === '/organization/devices') {
    PageComponent = OrganizationDevicesPage;
  } else if (cleanPath === '/admin/enrollment') {
    PageComponent = AdminEnrollmentPage;
  } else if (cleanPath.startsWith('/devices/')) {
    PageComponent = DeviceDetailPage;
  } else if (cleanPath === '/imei') {
    PageComponent = ImeiPage;
  } else if (cleanPath === '/alerts') {
    PageComponent = AlertsPage;
  } else if (cleanPath === '/report') {
    PageComponent = RecoveryPage;
  } else if (cleanPath === '/reports') {
    PageComponent = ReportsPage;
  } else if (cleanPath === '/community') {
    PageComponent = CommunityPage;
  } else if (cleanPath === '/pricing') {
    PageComponent = PricingPage;
  } else if (cleanPath === '/login') {
    PageComponent = LoginPage;
  } else if (cleanPath === '/profile') {
    PageComponent = ProfilePage;
  } else if (cleanPath === '/register') {
    PageComponent = RegisterPage;
  } else if (cleanPath === '/onboarding') {
    PageComponent = OnboardingPage;
  } else if (cleanPath === '/ai-assistant') {
    PageComponent = AiAssistantPage;
  } else if (cleanPath === '/personal') {
    PageComponent = PersonalPortalPage;
  } else if (cleanPath === '/personal/preferences') {
    PageComponent = PersonalPreferencesPage;
  } else if (cleanPath === '/personal/emergency') {
    PageComponent = PersonalEmergencyPage;
  } else if (cleanPath === '/personal/devices') {
    PageComponent = DevicesPage;
  } else if (cleanPath === '/personal/family') {
    PageComponent = PersonalFamilyPage;
  } else if (cleanPath === '/personal/safety') {
    PageComponent = PersonalEmergencyPage;
  } else if (cleanPath === '/personal/location' || cleanPath === '/personal/privacy') {
    PageComponent = PersonalLocationPage;
  } else if (cleanPath === '/personal/activity') {
    PageComponent = PersonalActivityPage;
  } else if (cleanPath === '/personal/recovery' || cleanPath === '/personal/detection') {
    // Owner recovery centre (replaces the former federation-based "My Detection Centre").
    PageComponent = OwnerRecoveryCentrePage;
  } else if (cleanPath === '/personal/security') {
    PageComponent = PersonalSecurityPage;
  } else if (cleanPath === '/dashboard') {
    PageComponent = DashboardPage;
  } else if (cleanPath === '/police' || cleanPath === '/police/dashboard') {
    PageComponent = PoliceDashboard;
  } else if (cleanPath === '/law-enforcement') {
    PageComponent = LawEnforcementPage;
  } else if (cleanPath === '/law-enforcement/cases') {
    PageComponent = LawEnforcementCasesPage;
  } else if (cleanPath === '/evidence') {
    PageComponent = EvidencePage;
  } else if (cleanPath === '/blockchain-ledger') {
    PageComponent = BlockchainLedgerPage;
  } else if (cleanPath === '/telecom' || cleanPath === '/telecom/dashboard') {
    PageComponent = TelecomDashboardPage;
  } else if (cleanPath === '/recovery-network') {
    PageComponent = RecoveryNetworkPage;
  } else if (cleanPath === '/marketplace' || cleanPath === '/commercial' || cleanPath === '/partner') {
    PageComponent = MarketplacePage;
  } else if (cleanPath === '/financial-dashboard') {
    PageComponent = FinancialDashboardPage;
  } else if (cleanPath === '/insurance') {
    PageComponent = InsurancePage;
  } else if (cleanPath === '/insurance-portal' || cleanPath === '/institutional/insurance/detection') {
    PageComponent = InsuranceOperationsPage;
  } else if (cleanPath === '/developer' || cleanPath === '/api-docs') {
    PageComponent = DeveloperPlatformPage;
  } else if (cleanPath === '/operations' || cleanPath === '/ops' || cleanPath === '/status') {
    PageComponent = OperationalExcellencePage;
  } else if (cleanPath === '/enterprise' || cleanPath === '/zerotrust' || cleanPath === '/governance') {
    PageComponent = EnterpriseExcellencePage;
  } else if (cleanPath === '/docs' || cleanPath === '/kb' || cleanPath === '/help') {
    PageComponent = DocsPage;
  } else if (cleanPath === '/ecosystem' || cleanPath === '/architecture') {
    PageComponent = EcosystemPage;
  } else if (cleanPath === '/global-ecosystem' || cleanPath === '/command-center' || cleanPath === '/federation') {
    PageComponent = GlobalEcosystemPage;
  } else if (cleanPath === '/trust-platform' || cleanPath === '/trust' || cleanPath === '/passport' || cleanPath === '/reputation') {
    PageComponent = TrustPlatformPage;
  } else if (cleanPath === '/dpi-platform' || cleanPath === '/dpi' || cleanPath === '/registry' || cleanPath === '/public-infrastructure') {
    PageComponent = DPIPlatformPage;
  } else if (cleanPath === '/law-enforcement-compliance' || cleanPath === '/evidence-compliance' || cleanPath === '/residency-compliance') {
    PageComponent = LawEnforcementCompliancePage;
  } else if (cleanPath === '/stos' || cleanPath === '/operating-system' || cleanPath === '/stos-kernel') {
    PageComponent = STOSPage;
  } else if (cleanPath === '/scp' || cleanPath === '/cloud-platform' || cleanPath === '/control-plane' || cleanPath === '/provisioning') {
    PageComponent = SCPPage;
  } else if (cleanPath === '/secp' || cleanPath === '/enterprise-company' || cleanPath === '/secp-platform' || cleanPath === '/company-ops') {
    PageComponent = SECPPage;
  } else if (cleanPath === '/ecosystem-platform' || cleanPath === '/digital-ecosystem' || cleanPath === '/platform-economy') {
    PageComponent = EcosystemPlatformPage;
  } else if (cleanPath === '/corporation' || cleanPath === '/simtrace-corp' || cleanPath === '/company' || cleanPath === '/corporate') {
    PageComponent = SimTraceCorporationPage;
  } else if (cleanPath === '/world' || cleanPath === '/simtrace-world' || cleanPath === '/world-platform' || cleanPath === '/universal-platform') {
    PageComponent = SimTraceWorldPage;
  } else if (cleanPath === '/operations/live') {
    PageComponent = LiveOperationsPage;
  } else if (cleanPath === '/intelligence/graph') {
    PageComponent = IntelligenceGraphPage;
  } else if (cleanPath.startsWith('/intelligence/entity/')) {
    PageComponent = EntityDetailPage;
  } else if (cleanPath === '/ai-center') {
    PageComponent = AiCenterPage;
  } else if (cleanPath === '/admin/ai-governance') {
    PageComponent = AIGovernancePage;
  } else if (cleanPath === '/admin/users') {
    PageComponent = AdminUsersPage;
  } else if (cleanPath.startsWith('/cases/') && cleanPath.includes('/reports')) {
    PageComponent = CaseReportsWorkspacePage;
  } else if (cleanPath.startsWith('/evidence/')) {
    PageComponent = EvidenceDetailPage;
  } else if (cleanPath === '/compliance' || cleanPath === '/compliance/dashboard') {
    PageComponent = ComplianceDashboardPage;
  } else if (cleanPath === '/compliance/audits') {
    PageComponent = ComplianceAuditsPage;
  } else if (cleanPath === '/trust-center') {
    PageComponent = TrustCenterPage;
  } else if (cleanPath === '/repairer' || cleanPath.startsWith('/repairer/')) {
    PageComponent = PhoneRepairerPage;
  } else if (cleanPath === '/business' || cleanPath.startsWith('/business/')) {
    PageComponent = BusinessWorkstationPage;
  } else if (cleanPath === '/organization') {
    PageComponent = BusinessWorkstationPage;
  } else if (cleanPath === '/admin/platform') {
    PageComponent = AdminPlatformControlPage;
  } else if (cleanPath === '/admin/devops') {
    PageComponent = AdminDevOpsPage;
  } else if (cleanPath === '/developers') {
    PageComponent = DeveloperPortalPage;
  } else if (cleanPath === '/field') {
    PageComponent = FieldOperationsPage;
  } else if (cleanPath === '/admin/customer-success') {
    PageComponent = AdminCustomerSuccessPage;
  } else if (cleanPath === '/admin/business') {
    PageComponent = AdminBusinessPage;
  } else if (cleanPath === '/telecom-portal' || cleanPath === '/institutional/telecom/detection') {
    PageComponent = TelecomDashboardPage;
  } else if (cleanPath === '/partners' || cleanPath === '/institutional') {
    PageComponent = InstitutionalPortalPage;
  } else if (cleanPath === '/admin/institutions') {
    PageComponent = InstitutionalGovernancePage;
  } else if (cleanPath === '/copilot') {
    PageComponent = InvestigatorAICopilotPage;
  } else if (cleanPath === '/geoint') {
    PageComponent = GeointDashboardPage;
  } else if (cleanPath === '/operations/map') {
    PageComponent = OperationalMapPage;
  } else if (cleanPath === '/executive') {
    PageComponent = ExecutiveDashboardPage;
  } else if (cleanPath === '/analytics') {
    PageComponent = CustomReportBuilderPage;
  } else if (cleanPath === '/collaboration') {
    PageComponent = CollaborationPortalPage;
  } else if (cleanPath === '/guardian') {
    PageComponent = GuardianPortalPage;
  }

  return (
    <ErrorBoundary>
      <Suspense
        fallback={
          <div style={{ maxWidth: 1000, margin: '2rem auto', padding: '0 1rem' }}>
            <SkeletonCard />
          </div>
        }
      >
        <PageComponent />
      </Suspense>
    </ErrorBoundary>
  );
}

function GlobalChrome() {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const update = () => setPath(window.location.pathname);
    window.addEventListener('popstate', update);
    window.addEventListener('simtrace:navigate', update);
    return () => { window.removeEventListener('popstate', update); window.removeEventListener('simtrace:navigate', update); };
  }, []);
  const isBusinessWorkspace = path === '/business' || path.startsWith('/business/') || path === '/organization' || path === '/repairer' || path.startsWith('/repairer/');
  const isTelecomWorkspace = path === '/telecom' || path === '/telecom/dashboard' || path === '/telecom-portal' || path === '/institutional/telecom/detection';
  const isInsuranceWorkspace = path === '/insurance-portal' || path === '/institutional/insurance/detection';
  if (path === '/' || isBusinessWorkspace || isTelecomWorkspace || isInsuranceWorkspace) return null;
  return <><Nav /><CustomerSuccessWidget /></>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <GlobalChrome />
          <main className={['/telecom','/telecom/dashboard','/telecom-portal','/institutional/telecom/detection'].includes(window.location.pathname) ? 'telecom-app-main' : (['/insurance-portal','/institutional/insurance/detection'].includes(window.location.pathname) ? 'insurance-app-main' : undefined)}>
            <PageRouter />
          </main>
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
