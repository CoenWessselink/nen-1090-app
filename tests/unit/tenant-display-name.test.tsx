import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SessionProvider, useSession } from '@/app/session/SessionContext';
import { useAuthStore } from '@/app/store/auth-store';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import { Sidebar } from '@/components/layout/Sidebar';
import { ManagementShell } from '@/components/layout/ManagementShell';
import LoginPage from '@/features/auth/LoginPage';
import CompanyManagementPage from '@/features/management/CompanyManagementPage';
import { InstellingenPage } from '@/features/instellingen/InstellingenPage';
import { HelpPage } from '@/features/help/HelpPage';
import { setLanguage } from '@/i18n/language';

// This suite verifies the login profile mapping; the existing auth routing
// suites verify the destination. Hash navigation avoids jsdom's reload limit.
vi.mock('@/features/auth/auth-utils', async (original) => ({
  ...(await original<typeof import('@/features/auth/auth-utils')>()),
  resolveLoginDestination: () => '#logged-in',
}));

const fetchMock = vi.fn();
const tenant = 'klant-metaal-bv-a1b2c3';
const tenantId = '10000000-0000-4000-8000-000000000001';
const displayName = 'Klant & Metaal BV';
const authUser = {
  email: 'beheerder@example.test',
  name: 'Voorbeeldgebruiker',
  tenant,
  tenant_id: tenantId,
  tenant_display_name: displayName,
  role: 'tenant_user',
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockSession(user: Record<string, unknown> = authUser, source = 'me', companyName = '') {
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), window.location.origin).pathname;
    if (path.endsWith('/auth/me')) {
      return source === 'refresh' ? response({}, 401) : response(user);
    }
    if (path.endsWith('/auth/login') || path.endsWith('/auth/refresh')) {
      return response({ access_token: 'response-token', user });
    }
    if (path.endsWith('/settings/company')) {
      return response({ tenant_id: tenantId, company_name: companyName });
    }
    throw new Error(`Unexpected request: ${path}`);
  });
}

function SessionIdentity() {
  const session = useSession();
  return <output data-testid="session-identity">{JSON.stringify({
    tenant: session.user?.tenant,
    tenantId: session.user?.tenantId,
    tenantDisplayName: session.user?.tenantDisplayName,
    contextTenant: session.tenant,
    planningReturn: session.hasPermission("planning.return"),
    isBootstrapping: session.isBootstrapping,
  })}</output>;
}

function renderSession(children: ReactNode = <HelpPage />, path = '/beheer') {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cache}>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <SessionIdentity />
          <Sidebar mobileOpen={false} />
          <ManagementShell>{children}</ManagementShell>
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function identity() {
  return JSON.parse(screen.getByTestId('session-identity').textContent || '{}');
}

async function expectCompanyLabel(label: string) {
  await waitFor(() => expect(identity().isBootstrapping).toBe(false));
  for (const name of ['Werkomgeving', 'Beheeromgeving']) {
    expect(within(screen.getByRole('complementary', { name })).getByText(label)).toBeInTheDocument();
  }
}

beforeEach(() => {
  useAuthStore.getState().clearSession();
  setLanguage('nl', false);
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('tenant display name stays separate from the session identifier', () => {
  it('preserves the login response through the real login form and shows the company name', async () => {
    mockSession();
    const user = userEvent.setup();
    const login = render(<MemoryRouter><LoginPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }));
    await user.type(screen.getByLabelText('E-mail'), authUser.email);
    await user.type(screen.getByLabelText('Wachtwoord', { exact: true }), 'ExamplePass123!');
    await user.click(screen.getByRole('button', { name: 'Inloggen', exact: true }));
    await waitFor(() => expect(useAuthStore.getState().user).toMatchObject({
      tenant,
      tenantId,
      tenantDisplayName: displayName,
      name: authUser.name,
    }));
    login.unmount();
    renderSession();
    await expectCompanyLabel(displayName);
    expect(identity()).toMatchObject({ tenant, tenantId, contextTenant: tenant });
  });

  it.each(['me', 'refresh'])('hydrates %s into visible labels without replacing the slug', async (source) => {
    mockSession(authUser, source);
    renderSession();
    await expectCompanyLabel(displayName);
    expect(identity()).toMatchObject({ tenant, tenantId, contextTenant: tenant, tenantDisplayName: displayName });
    expect(useAuthStore.getState().user).toMatchObject({ tenant, tenantId, tenantDisplayName: displayName });
    expect(screen.getByText(`Je rol bepaalt welke handelingen je kunt uitvoeren. Vraag de beheerder van ${displayName} om je toegang te controleren.`)).toBeInTheDocument();
  });

  it.each([
    ['me', undefined], ['me', null], ['me', '   '],
    ['refresh', undefined], ['refresh', null], ['refresh', '   '],
  ])('falls back to the legacy slug for %s with display name %s', async (source, name) => {
    mockSession({ ...authUser, tenant_display_name: name }, source as string);
    renderSession();
    await expectCompanyLabel(tenant);
    expect(identity()).toMatchObject({ tenant, tenantId, contextTenant: tenant });
    expect(useAuthStore.getState().user?.tenantDisplayName).toBeUndefined();
  });

  it('uses the company name in the overview while leaving the legal profile empty', async () => {
    mockSession();
    renderSession(<CompanyManagementPage />);
    await expectCompanyLabel(displayName);
    expect(await screen.findByText(`Bedrijfsbeheer voor ${displayName}. Je gegevens, gebruikers en abonnement op één plek.`)).toBeInTheDocument();
    const company = screen.getByRole('heading', { name: 'Bedrijfsgegevens' }).closest('section')!;
    await waitFor(() => expect(within(company).getAllByText('Nog niet ingevuld').length).toBeGreaterThan(0));
    expect(within(company).queryByText(displayName)).not.toBeInTheDocument();
  });

  it('preserves a separately entered legal company name in the overview', async () => {
    mockSession(authUser, 'me', 'Juridische Metaalgroep BV');
    renderSession(<CompanyManagementPage />);
    await expectCompanyLabel(displayName);
    expect(await screen.findByText('Bedrijfsbeheer voor Juridische Metaalgroep BV. Je gegevens, gebruikers en abonnement op één plek.')).toBeInTheDocument();
    expect(useAuthStore.getState().user?.tenant).toBe(tenant);
  });

  it('shows the company name next to the account on organisation settings', async () => {
    mockSession();
    renderSession(<InstellingenPage />, '/instellingen?tab=organisatie');
    await expectCompanyLabel(displayName);
    const account = screen.getByRole('heading', { name: 'Mijn account' }).parentElement!;
    expect(within(account).getByText(displayName)).toBeInTheDocument();
    expect(within(account).queryByText(tenant)).not.toBeInTheDocument();
  });

  it('uses the support target name and restores the actor label without changing actor identifiers', async () => {
    mockSession({ ...authUser, role: 'platform_admin' });
    useSupportSessionStore.getState().start({
      id: 'support-a', tenant_id: 'target-tenant-id', tenant_name: 'Bekeken Bedrijf BV',
      mode: 'read_only', expires_at: '2099-01-01T00:00:00Z',
    });
    renderSession();
    await expectCompanyLabel('Bekeken Bedrijf BV');
    expect(identity()).toMatchObject({ tenantId: 'target-tenant-id', tenantDisplayName: 'Bekeken Bedrijf BV' });
    expect(useAuthStore.getState().user).toMatchObject({ tenant, tenantId, tenantDisplayName: displayName });
    for (const name of ['Werkomgeving', 'Beheeromgeving']) {
      expect(within(screen.getByRole('complementary', { name })).queryByText(displayName)).not.toBeInTheDocument();
    }
    act(() => useSupportSessionStore.getState().clear());
    await expectCompanyLabel(displayName);
    expect(identity()).toMatchObject({ tenant, tenantId, contextTenant: tenant });
  });

  it('keeps impersonation label metadata separate and restores the original user', () => {
    const original = { email: authUser.email, tenant, tenantId, tenantDisplayName: displayName };
    const target = { email: 'target@example.test', tenant: 'target-slug', tenantId: 'target-id', tenantDisplayName: 'Doelbedrijf BV' };
    useAuthStore.getState().startImpersonation('response-token', target, original);
    expect(useAuthStore.getState().impersonation).toMatchObject({ tenantName: 'Doelbedrijf BV', tenantId: 'target-id' });
    expect(useAuthStore.getState().user).toEqual(target);
    useAuthStore.getState().stopImpersonation();
    expect(useAuthStore.getState().user).toEqual(original);
  });
});


describe('inspection return permission', () => {
  it.each([
    ['tenant_admin', true], ['owner', true], ['tenant_user', true], ['tenantuser', true],
    ['inspector', true], ['welding_coordinator', true], ['qc', true],
    ['viewer', false], ['user', false], ['auditor', false], ['guest', false], ['planner', false],
    ['platform_admin', false], ['superadmin', false], ['support', false], ['other', false],
  ] as const)('checks the live session for %s', async (role, allowed) => {
    mockSession({ ...authUser, role });
    renderSession();
    await waitFor(() => expect(identity().isBootstrapping).toBe(false));
    expect(identity().planningReturn).toBe(allowed);
  });

  it('disables the return when the account enters support mode', async () => {
    mockSession({ ...authUser, role: 'tenant_admin' });
    renderSession();
    await waitFor(() => expect(identity().planningReturn).toBe(true));
    act(() => useSupportSessionStore.getState().start({
      id: 'preview', tenant_id: 'target', tenant_name: 'QA',
      expires_at: new Date(Date.now() + 60000).toISOString(), mode: 'read_only',
    }));
    expect(identity().planningReturn).toBe(false);
    act(() => useSupportSessionStore.getState().clear());
  });
});
