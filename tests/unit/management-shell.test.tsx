import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ManagementShell, isManagementRoute } from '@/components/layout/ManagementShell';
import CompanyManagementPage from '@/features/management/CompanyManagementPage';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import { getTenantBillingStatus } from '@/api/billing';
import { getCompanySettings } from '@/api/settings';

const session = vi.hoisted(() => ({
  permissions: new Set<string>(),
  user: { tenant: 'Mijn bedrijf', tenantId: 'company-a', email: 'beheerder@example.test', role: 'tenant_admin' },
}));

vi.mock('@/app/session/SessionContext', () => ({
  useSession: () => ({
    user: session.user,
    isAuthenticated: true,
    isImpersonating: false,
    hasPermission: (permission: string) => session.permissions.has(permission),
  }),
}));
vi.mock('@/api/billing', async (original) => ({
  ...(await original<typeof import('@/api/billing')>()),
  getTenantBillingStatus: vi.fn(),
}));
vi.mock('@/api/settings', async (original) => ({
  ...(await original<typeof import('@/api/settings')>()),
  getCompanySettings: vi.fn(),
}));
vi.mock('@/components/layout/SupportSessionBanner', () => ({ SupportSessionBanner: () => null }));
vi.mock('@/components/notifications/NotificationCenter', () => ({ NotificationCenter: () => null }));
vi.mock('@/components/notifications/ToastViewport', () => ({ ToastViewport: () => null }));

beforeEach(() => {
  useSupportSessionStore.getState().clear();
  session.permissions = new Set(['settings.read', 'settings.write', 'billing.read']);
  session.user = { tenant: 'Mijn bedrijf', tenantId: 'company-a', email: 'beheerder@example.test', role: 'tenant_admin' };
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
});

function renderShell(path: string, page = false) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cache}>
      <MemoryRouter initialEntries={[path]}>
        <ManagementShell>{page ? <CompanyManagementPage /> : <h1>Pagina-inhoud</h1>}</ManagementShell>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('keeps tenant administrators in company navigation with an explicit logout route', () => {
  renderShell('/beheer?tab=gebruikers');
  const navigation = within(screen.getByRole('navigation', { name: 'Beheernavigatie' }));
  expect(navigation.getByRole('link', { name: 'Gebruikers' })).toHaveAttribute('aria-current', 'page');
  expect(navigation.queryByRole('link', { name: 'Klanten', exact: true })).not.toBeInTheDocument();
  expect(navigation.queryByRole('link', { name: 'Betaalinstellingen' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Uitloggen' })).toHaveAttribute('href', '/logout');
  expect(screen.getByRole('link', { name: 'Naar app' })).toHaveAttribute('href', '/dashboard');
});

it.each([
  ['/superadmin/tenant/customer-a/profile?tab=users', 'Klanten'],
  ['/superadmin/commercial-governance?tenant=customer-a', 'Klanten'],
  ['/superadmin/invoices/invoice-a', 'Betaalbeheer'],
  ['/superadmin/betaalinstellingen', 'Betaalinstellingen'],
  ['/beheer?tab=instellingen', 'Bedrijfsgegevens'],
])('marks exactly the relevant management item for %s', (path, label) => {
  session.permissions.add('tenants.read');
  renderShell(path);
  const nav = screen.getByRole('navigation', { name: 'Beheernavigatie' });
  expect(within(nav).getByRole('link', { name: label, exact: true })).toHaveAttribute('aria-current', 'page');
  expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
});

it('keeps support sessions out of company settings, billing and platform menus', () => {
  session.permissions.add('tenants.read');
  useSupportSessionStore.getState().start({ id: 'support-a', tenant_id: 'customer-a', tenant_name: 'Supportklant', mode: 'read_only', expires_at: '2099-01-01T00:00:00Z' });
  renderShell('/beheer?tab=bedrijfsgegevens', true);
  const navigation = within(screen.getByRole('navigation', { name: 'Beheernavigatie' }));
  expect(navigation.queryByRole('link', { name: 'Bedrijfsgegevens' })).not.toBeInTheDocument();
  expect(navigation.queryByRole('link', { name: 'Abonnement' })).not.toBeInTheDocument();
  expect(navigation.queryByRole('link', { name: 'Betaalinstellingen' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Meekijken in de werkomgeving' })).toBeInTheDocument();
  expect(getTenantBillingStatus).not.toHaveBeenCalled();
  expect(getCompanySettings).not.toHaveBeenCalled();
});

it('shows a resolvable missing-company error instead of loading disabled queries forever', () => {
  session.user.tenantId = '';
  renderShell('/beheer', true);
  expect(screen.getByRole('alert')).toHaveTextContent('Bedrijfsomgeving niet beschikbaar');
  expect(screen.getByRole('link', { name: 'Opnieuw aanmelden' })).toHaveAttribute('href', '/logout');
  expect(screen.queryByText('Gegevens laden…')).not.toBeInTheDocument();
  expect(getTenantBillingStatus).not.toHaveBeenCalled();
  expect(getCompanySettings).not.toHaveBeenCalled();
});

it('selects the same shell for canonical management routes and trailing slashes', () => {
  for (const path of ['/beheer', '/beheer/', '/billing', '/billing/', '/superadmin', '/superadmin/', '/superadmin/klanten']) {
    expect(isManagementRoute(path)).toBe(true);
  }
  for (const path of ['/projecten', '/beheerder', '/billing/success']) expect(isManagementRoute(path)).toBe(false);
});
