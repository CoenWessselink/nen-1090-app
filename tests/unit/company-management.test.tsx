import { beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiRequest } from '@/api/client';
import { getTenantBillingStatus, type CustomerBillingStatus } from '@/api/billing';
import { getCompanySettings } from '@/api/settings';
import CompanyManagementPage from '@/features/management/CompanyManagementPage';
import { getCompanyMembers } from '@/features/management/companyManagementApi';

const context = vi.hoisted(() => ({
  user: {
    email: 'beheerder@example.test',
    tenant: 'Bedrijf A',
    tenantId: '00000000-0000-4000-8000-000000000001',
    role: 'tenant_admin',
  },
  permissions: new Set<string>(),
}));

vi.mock('@/app/session/SessionContext', () => ({
  useSession: () => ({
    user: context.user,
    isAuthenticated: true,
    hasPermission: (permission: string) => context.permissions.has(permission),
  }),
}));
vi.mock('@/api/client', async (original) => ({
  ...(await original<typeof import('@/api/client')>()),
  apiRequest: vi.fn(),
}));
vi.mock('@/api/billing', async (original) => ({
  ...(await original<typeof import('@/api/billing')>()),
  getTenantBillingStatus: vi.fn(),
}));
vi.mock('@/api/settings', async (original) => ({
  ...(await original<typeof import('@/api/settings')>()),
  getCompanySettings: vi.fn(),
}));

const billing: CustomerBillingStatus = {
  ok: true,
  tenant_id: context.user.tenantId,
  tenant_name: 'Bedrijf A',
  tenant_status: 'active',
  access_mode: 'full_access',
  revision: 3,
  users_count: 7,
  subscription: {
    plan_code: 'professional',
    plan_name: 'Professional A',
    status: 'active',
    seats: 10,
    amount_cents: 5000,
    currency: 'EUR',
    billing_cycle: 'monthly',
    current_period_start: '2026-12-01T00:00:00Z',
    current_period_end: '2027-01-01T00:00:00Z',
    trial_ends_at: null,
    provider_subscription_id: null,
    revision: 3,
  },
};

beforeEach(() => {
  context.user = {
    email: 'beheerder@example.test',
    tenant: 'Bedrijf A',
    tenantId: billing.tenant_id,
    role: 'tenant_admin',
  };
  context.permissions = new Set(['settings.read', 'settings.write', 'billing.read']);
  vi.mocked(getTenantBillingStatus).mockReset().mockResolvedValue(billing);
  vi.mocked(getCompanySettings).mockReset().mockResolvedValue({
    tenant_id: billing.tenant_id,
    company_name: 'Bedrijf A',
    contact_person: 'Beheerder',
    email: 'administratie@example.test',
    address_line_1: 'Voorbeeldstraat 10',
    postal_code: '1000 AA',
    city: 'Voorbeeld',
  });
  vi.mocked(apiRequest).mockReset();
});

function renderPage(tab = 'overzicht') {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={cache}>
      <MemoryRouter initialEntries={[`/beheer?tab=${tab}`]}>
        <CompanyManagementPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree());
  return { cache, rerender: () => view.rerender(tree()), user: userEvent.setup() };
}

it('does not request company members when a non-admin opens the users URL directly', () => {
  context.permissions = new Set(['settings.read']);
  context.user.role = 'tenant_user';
  renderPage('gebruikers');
  expect(screen.getByRole('alert')).toHaveTextContent('voor de bedrijfsbeheerder');
  expect(apiRequest).not.toHaveBeenCalled();
  expect(getTenantBillingStatus).not.toHaveBeenCalled();
});

it('keeps company and billing requests out of an ordinary viewer overview', () => {
  context.permissions.clear();
  context.user.role = 'viewer';
  renderPage();
  expect(screen.getByRole('heading', { name: 'Overzicht' })).toBeInTheDocument();
  expect(screen.getByText('Lezer')).toBeInTheDocument();
  expect(getCompanySettings).not.toHaveBeenCalled();
  expect(getTenantBillingStatus).not.toHaveBeenCalled();
  expect(screen.queryByRole('link', { name: 'Abonnement bekijken' })).not.toBeInTheDocument();
});

it('shows actual membership counts without relabelling them as active users', async () => {
  renderPage();
  const count = await screen.findByText('10 gebruikersplaatsen in het abonnement');
  expect(count.closest('section')).toHaveTextContent('Gebruikers7');
  expect(screen.queryByText('Actieve gebruikers')).not.toBeInTheDocument();
  expect(await screen.findByText('Professional A')).toBeInTheDocument();
  expect(screen.getByText('administratie@example.test')).toBeInTheDocument();
});

it('rejects a billing response for a different tenant instead of displaying it', async () => {
  vi.mocked(getTenantBillingStatus).mockResolvedValue({ ...billing, tenant_id: '00000000-0000-4000-8000-000000000002' });
  renderPage();
  expect(await screen.findByRole('alert')).toHaveTextContent('andere bedrijfsomgeving');
  expect(screen.queryByText('Professional A')).not.toBeInTheDocument();
});

it('does not display cached subscription data while switching companies', async () => {
  context.permissions = new Set(['billing.read']);
  const { rerender } = renderPage();
  await screen.findByText('Professional A');
  let resolveNext!: (value: CustomerBillingStatus) => void;
  vi.mocked(getTenantBillingStatus).mockImplementationOnce(() => new Promise((resolve) => { resolveNext = resolve; }));
  context.user = { ...context.user, tenantId: '00000000-0000-4000-8000-000000000002', tenant: 'Bedrijf B' };
  rerender();
  expect(screen.queryByText('Professional A')).not.toBeInTheDocument();
  await act(async () => resolveNext({ ...billing, tenant_id: context.user.tenantId, tenant_name: 'Bedrijf B', subscription: { ...billing.subscription, plan_name: 'Professional B' } }));
  expect(await screen.findByText('Professional B')).toBeInTheDocument();
});

it('loads only the tenant team endpoint and combines search, role and status filters', async () => {
  vi.mocked(apiRequest).mockResolvedValue({
    ok: true,
    users: [
      { tenant_user_id: 'membership-1', user_id: 'user-1', email: 'beheerder@example.test', name: 'Anna', role: 'tenant_admin', status: 'active', created_at: '2026-11-01T00:00:00Z' },
      { tenant_user_id: 'membership-2', user_id: 'user-2', email: 'inspecteur@example.test', name: 'Bart', role: 'inspector', status: 'deactivated', created_at: '2026-11-02T00:00:00Z' },
    ],
  });
  const { user } = renderPage('gebruikers');
  await screen.findByText('Anna (jij)');
  expect(apiRequest).toHaveBeenCalledWith('/team/users');
  expect(screen.getByText('2 accounts · 1 actief')).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Status'), 'deactivated');
  expect(screen.queryByText('Anna (jij)')).not.toBeInTheDocument();
  expect(screen.getByText('Bart')).toBeInTheDocument();
  await user.type(screen.getByLabelText('Zoek naam of e-mailadres'), 'inspecteur');
  await user.selectOptions(screen.getByLabelText('Rol'), 'inspector');
  expect(within(screen.getByRole('table')).getByText('Bart')).toBeInTheDocument();
  await user.clear(screen.getByLabelText('Zoek naam of e-mailadres'));
  await user.type(screen.getByLabelText('Zoek naam of e-mailadres'), 'ontbreekt');
  expect(screen.getByText('Geen gebruikers gevonden. Pas je zoekopdracht of filters aan.')).toBeInTheDocument();
});

it('does not turn a malformed users response into an empty successful list', async () => {
  vi.mocked(apiRequest).mockResolvedValue({ ok: true });
  await expect(getCompanyMembers()).rejects.toThrow('onvolledig');
  renderPage('gebruikers');
  expect(await screen.findByRole('alert')).toHaveTextContent('gebruikersgegevens zijn onvolledig');
  expect(screen.queryByText('0 accounts · 0 actief')).not.toBeInTheDocument();
});
