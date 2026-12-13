import { t } from '@/i18n';
import {
  Building2,
  CreditCard,
  FileCheck2,
  FolderKanban,
  LayoutDashboard,
  Settings,
} from 'lucide-react';
import { Navigate, useParams, useLocation } from 'react-router-dom';
import { AppShell } from '@/app/layout/AppShell';
import { ProtectedRoute } from '@/app/router/ProtectedRoute';
import { RoleGuard } from '@/app/router/RoleGuard';
import { MobileDashboardPage } from '@/features/mobile/MobileDashboardPage';
import { GuestProjectPage } from '@/features/mobile/GuestProjectPage';
import { ProjectInvitationsPage } from '@/features/mobile/ProjectInvitationsPage';
import { MobileProjectsPage } from '@/features/mobile/MobileProjectsPage';
import {
  ActivateAccountPage,
  BillingPage,
  BillingSuccessPage,
  CompanyManagementPage,
  PaymentSettingsPage,
  ChangePasswordPage,
  ForgotPasswordPage,
  InstellingenPage,
  InspectionTemplatesPage,
  LogoutPage,
  MobileAssemblyCreatePage,
  MobileCeDossierPage,
  MobileDocumentsPage,
  MobilePdfViewerPage,
  MobileProject360Page,
  MobileProjectCreatePage,
  MobileRapportagePage,
  MobileWeldCreatePage,
  MobileWeldEditPage,
  MobileWeldsPage,
  CeReportPrintPage,
  NormsSettingsPage,
  ResetPasswordPage,
  SuperadminPage,
  CustomersPage,
  ProjectHistoryPage,
  ProjectInvitationPage,
  HelpPage,
  SuperadminControlCenterPage,
  SuperadminCommercialGovernancePage,
  InvoiceManagerPage,
  InvoiceDetailPage,
  InvoicePdfPage,
  TenantProfilePage,
  WeldInspectionDetailPage,
} from '@/app/router/lazyPages';
import { NotFoundPage } from '@/components/feedback/NotFoundPage';
import LoginPage from '@/features/auth/LoginPage';
import AccessCallbackPage from '@/features/auth/AccessCallbackPage';

function PreserveQueryRedirect({ to }: { to: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={to + search + hash} replace />;
}

function CeDossierRedirect() {
  const { projectId } = useParams<{ projectId: string }>();
  return <Navigate to={`/projecten/${projectId}/ce-v2`} replace />;
}

// Platform administration is intentionally limited to platform roles. Tenant
// ADMIN/TENANT_ADMIN users manage only their own tenant and must never reach
// platform-wide routes or navigation.
export const PLATFORM_ADMIN_ROLES = [
  'SUPERADMIN',
  'SUPER_ADMIN',
  'PLATFORM_ADMIN',
  'PLATFORMADMIN',
  'platform_admin',
  'superadmin',
] as const;

export const appRouteMeta = [
  {
    path: '/dashboard',
    get label() { return t("Overzicht"); },
    icon: LayoutDashboard,
    get description() { return t("Mijn werk en aandachtspunten"); },
    showInSidebar: true,
    keywords: ['dashboard', 'home'],
  },
  {
    path: '/projecten',
    get label() { return t("Projecten"); },
    icon: FolderKanban,
    get description() { return t("Projecten"); },
    showInSidebar: true,
    keywords: ['projecten', 'projects', 'project'],
  },
  {
    path: '/rapportage',
    get label() { return t("Rapportarchief"); },
    icon: FileCheck2,
    get description() { return t("Rapportarchief"); },
    showInSidebar: true,
    keywords: ['rapportage', 'reports', 'ce'],
  },
  {
    path: '/settings-v2',
    get label() { return t("Instellingen"); },
    icon: Settings,
    get description() { return t("Instellingen"); },
    showInSidebar: true,
    keywords: ['instellingen', 'settings', 'v2'],
  },
  {
    path: '/billing',
    get label() { return t("Abonnement"); },
    icon: CreditCard,
    get description() { return t("Mijn abonnement en facturen"); },
    showInSidebar: true,
    keywords: ['billing', 'facturatie', 'mollie'],
  },
  {
    path: '/superadmin/klanten',
    get label() { return t("Klanten"); },
    icon: Building2,
    get description() { return t("Klantbeheer en klantdossiers"); },
    roles: [...PLATFORM_ADMIN_ROLES],
    showInSidebar: false,
    keywords: ['klant', 'bedrijf', 'organisatie'],
  },
  {
    path: '/superadmin/invoices',
    get label() { return t("Facturatie"); },
    icon: CreditCard,
    get description() { return t("Facturen voor klanten"); },
    roles: [...PLATFORM_ADMIN_ROLES],
    showInSidebar: false,
    keywords: ['factuur', 'facturen'],
  },
  {
    path: '/superadmin/control-center',
    get label() { return t("Systeem"); },
    icon: Settings,
    get description() { return t("Platformstatus, fouten en onboarding"); },
    roles: [...PLATFORM_ADMIN_ROLES],
    showInSidebar: false,
    keywords: ['systeem', 'fout', 'status'],
  },
  {
    path: '/superadmin',
    get label() { return t("Superadmin"); },
    icon: Building2,
    get description() { return t("Platformbeheer"); },
    roles: [...PLATFORM_ADMIN_ROLES],
    showInSidebar: true,
    keywords: ['superadmin', 'platformbeheer', 'tenant'],
  },
];

export const routerConfig = [
  { path: '/projecten/gast/:invitationId', element: <GuestProjectPage /> },
  { path: '/login', element: <LoginPage /> },
  { path: '/auth/access/:method', element: <AccessCallbackPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  {
    path: '/set-password',
    element: <PreserveQueryRedirect to="/activate-account" />,
  },
  { path: '/activate-account', element: <ActivateAccountPage /> },
  { path: '/activate', element: <ActivateAccountPage /> },
  { path: '/logout', element: <LogoutPage /> },
  {
    path: '/change-password',
    element: (
      <ProtectedRoute>
        <ChangePasswordPage />
      </ProtectedRoute>
    ),
  },
  { path: '/billing/success', element: <ProtectedRoute><BillingSuccessPage /></ProtectedRoute> },
  {
    path: '/',
    element: (
      <ProtectedRoute>
        <AppShell />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', element: <MobileDashboardPage /> },
      { path: 'projecten', element: <MobileProjectsPage /> },
      { path: 'projects', element: <Navigate to="/projecten" replace /> },
      { path: 'projecten/uitnodiging/:invitationId', element: <ProjectInvitationPage /> },
      { path: 'projecten/nieuw', element: <MobileProjectCreatePage /> },
      { path: 'projecten/uitnodigingen', element: <ProjectInvitationsPage /> },
      { path: 'projecten/:projectId/uitnodigingen', element: <ProjectInvitationsPage /> },
      {
        path: 'projecten/:projectId',
        element: <Navigate to="overzicht" replace />,
      },
      {
        path: 'projecten/:projectId/overzicht',
        element: <MobileProject360Page />,
      },
      {
        path: 'projecten/:projectId/historie',
        element: <ProjectHistoryPage />,
      },
      {
        path: 'projecten/:projectId/bewerken',
        element: <MobileProjectCreatePage />,
      },
      {
        path: 'projecten/:projectId/assemblies',
        element: <Navigate to="nieuw" replace />,
      },
      {
        path: 'projecten/:projectId/assemblies/nieuw',
        element: <MobileAssemblyCreatePage />,
      },
      { path: 'projecten/:projectId/lassen', element: <MobileWeldsPage /> },
      {
        path: 'projecten/:projectId/lascontrole',
        element: <Navigate to="../lassen" replace />,
      },
      {
        path: 'projecten/:projectId/lassen/nieuw',
        element: <MobileWeldCreatePage />,
      },
      { path: 'lassen/nieuw', element: <MobileWeldCreatePage /> },
      {
        path: 'projecten/:projectId/lassen/:weldId',
        element: <Navigate to="inspectie" replace />,
      },
      {
        path: 'projecten/:projectId/lassen/:weldId/bewerken',
        element: <MobileWeldEditPage />,
      },
      {
        path: 'projecten/:projectId/lassen/:weldId/inspectie',
        element: <WeldInspectionDetailPage />,
      },
      {
        path: 'projecten/:projectId/documenten',
        element: <MobileDocumentsPage />,
      },
      {
        path: 'projecten/:projectId/documenten/:documentId/viewer',
        element: <MobilePdfViewerPage />,
      },
      {
        path: 'projecten/:projectId/ce-dossier',
        element: <CeDossierRedirect />,
      },
      { path: 'projecten/:projectId/ce-v2', element: <MobileCeDossierPage /> },
      {
        path: 'projecten/:projectId/ce-report',
        element: <CeReportPrintPage />,
      },
      {
        path: 'projecten/:projectId/pdf-viewer',
        element: <MobilePdfViewerPage />,
      },
      { path: 'lascontrole', element: <Navigate to="/projecten" replace /> },
      { path: 'planning', element: <Navigate to="/projecten" replace /> },
      { path: 'ce-dossier', element: <Navigate to="/projecten" replace /> },
      { path: 'rapportage', element: <MobileRapportagePage /> },
      { path: 'reports', element: <Navigate to="/rapportage" replace /> },
      {
        path: 'instellingen',
        element: <PreserveQueryRedirect to="/settings-v2" />,
      },
      {
        path: 'settings',
        element: <PreserveQueryRedirect to="/settings-v2" />,
      },
      { path: 'settings-v2', element: <InstellingenPage /> },
      { path: 'instellingen/templates', element: <InspectionTemplatesPage /> },
      { path: 'instellingen/normeringen', element: <NormsSettingsPage /> },
      { path: 'beheer', element: <CompanyManagementPage /> },
      { path: 'billing', element: <RoleGuard permission="billing.read"><BillingPage /></RoleGuard> },
      {
        path: 'superadmin/betaalinstellingen',
        element: (
          <RoleGuard allow={[...PLATFORM_ADMIN_ROLES]}>
            <PaymentSettingsPage />
          </RoleGuard>
        ),
      },
      {
        path: 'superadmin',
        element: (
          <RoleGuard allow={[...PLATFORM_ADMIN_ROLES]}>
            <SuperadminPage />
          </RoleGuard>
        ),
      },
      { path: 'help', element: <HelpPage /> },
      {
        path: 'superadmin/klanten',
        element: (
          <RoleGuard allow={[...PLATFORM_ADMIN_ROLES]}>
            <CustomersPage />
          </RoleGuard>
        ),
      },
      { path: 'superadmin-v2', element: <Navigate to="/superadmin" replace /> },
      {
        path: 'superadmin/control-center',
        element: (
          <RoleGuard allow={[...PLATFORM_ADMIN_ROLES]}>
            <SuperadminControlCenterPage />
          </RoleGuard>
        ),
      },
      {
        path: 'superadmin/commercial-governance',
        element: (
          <RoleGuard allow={[...PLATFORM_ADMIN_ROLES]}>
            <SuperadminCommercialGovernancePage />
          </RoleGuard>
        ),
      },
      {
        path: 'superadmin/invoices',
        element: (
          <RoleGuard allow={[...PLATFORM_ADMIN_ROLES]}>
            <InvoiceManagerPage />
          </RoleGuard>
        ),
      },
      {
        path: 'superadmin/invoices/:invoiceId',
        element: (
          <RoleGuard allow={[...PLATFORM_ADMIN_ROLES]}>
            <InvoiceDetailPage />
          </RoleGuard>
        ),
      },
      {
        path: 'superadmin/invoices/:invoiceId/pdf',
        element: (
          <RoleGuard allow={[...PLATFORM_ADMIN_ROLES]}>
            <InvoicePdfPage />
          </RoleGuard>
        ),
      },
      {
        path: 'superadmin/tenant/:tenantId/profile',
        element: (
          <RoleGuard allow={[...PLATFORM_ADMIN_ROLES]}>
            <TenantProfilePage />
          </RoleGuard>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
