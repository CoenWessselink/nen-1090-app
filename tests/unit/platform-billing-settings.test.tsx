import { beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiRequest } from '@/api/client';
import { getPlatformBillingSettings, platformBillingSettingsSchema, type PlatformBillingSettings } from '@/api/platformBillingSettings';
import PaymentSettingsPage from '@/features/management/PaymentSettingsPage';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';

const context = vi.hoisted(() => ({ permitted: true, impersonating: false }));
vi.mock('@/app/session/SessionContext', () => ({
  useSession: () => ({
    user: { email: 'platform@example.test', tenant: 'Platform', tenantId: 'platform-a', role: 'platform_admin' },
    isAuthenticated: true,
    isImpersonating: context.impersonating,
    hasPermission: (permission: string) => permission === 'tenants.read' && context.permitted,
  }),
}));
vi.mock('@/api/client', async (original) => ({
  ...(await original<typeof import('@/api/client')>()),
  apiRequest: vi.fn(),
}));

const settings: PlatformBillingSettings = {
  ok: true,
  editable: false,
  configuration_source: 'server',
  checkout_configured: true,
  provider: { name: 'Mollie', mode: 'live', configured: true, verified: false, verification_status: 'not_checked', dashboard_url: 'https://my.mollie.com/dashboard', recovery_mode: false },
  seller: { name: 'Verkoper BV', address: 'Voorbeeldstraat 10', email: 'administratie@example.test', vat_number: 'NL123456789B01', kvk: '12345678', iban: null },
  urls: { app_url: 'https://app.example.test', api_url: 'https://api.example.test', marketing_url: 'https://example.test', terms_url: 'https://example.test/voorwaarden', webhook_url: 'https://api.example.test/api/v1/billing/customer-webhook' },
  terms: { url: 'https://example.test/voorwaarden', version: null, version_recorded: false },
  public_plans: [{ billing_cycle: 'monthly', seats: 1, plan_name: 'Professional', currency: 'EUR', unit_gross_cents: 1210, subtotal_cents: 1000, vat_cents: 210, total_cents: 1210, vat_percent: 21, pricing_basis: 'gross' }],
  tenant_prices: [{ billing_cycle: 'monthly', unit_amount_cents: 1000, pricing_basis: 'net', pricing_source: 'configured' }],
  issues: [],
  recurring: { implementation_available: true, provider_verified: false, status: 'not_checked' },
};

beforeEach(() => {
  context.permitted = true;
  context.impersonating = false;
  useSupportSessionStore.getState().clear();
  vi.mocked(apiRequest).mockReset().mockImplementation(async (path) => path.startsWith('/superadmin/billing/notices?') ? { ok: true, items: [] } : settings);
});

function renderSettings() {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={cache}><MemoryRouter><PaymentSettingsPage /></MemoryRouter></QueryClientProvider>);
  return cache;
}

it('shows configuration without claiming that a provider payment or mandate was tested', async () => {
  renderSettings();
  expect(await screen.findByDisplayValue('Verkoper BV')).toHaveAttribute('readonly');
  expect(screen.getByText('Mollie-liveomgeving ingesteld')).toBeInTheDocument();
  expect(screen.getByText(/niet automatisch als getest aangemerkt/)).toBeInTheDocument();
  expect(screen.getByText('Bekijk de bevestigde betaalstatus bij de klant.')).toBeInTheDocument();
  expect(apiRequest).toHaveBeenCalledWith('/superadmin/billing/settings');
  expect(screen.queryByRole('button', { name: /opslaan/i })).not.toBeInTheDocument();
});

it('rejects totals that do not match tax or per-seat pricing', () => {
  const plan = settings.public_plans[0];
  expect(platformBillingSettingsSchema.safeParse({ ...settings, public_plans: [{ ...plan, total_cents: 1211 }] }).success).toBe(false);
  expect(platformBillingSettingsSchema.safeParse({ ...settings, public_plans: [{ ...plan, unit_gross_cents: 1211 }] }).success).toBe(false);
});

it('rejects an unearned verified-provider status and unsafe dashboard destinations', () => {
  expect(platformBillingSettingsSchema.safeParse({ ...settings, provider: { ...settings.provider, verified: true } }).success).toBe(false);
  expect(platformBillingSettingsSchema.safeParse({ ...settings, recurring: { ...settings.recurring, provider_verified: true } }).success).toBe(false);
  expect(platformBillingSettingsSchema.safeParse({ ...settings, provider: { ...settings.provider, dashboard_url: 'https://different.example.test' } }).success).toBe(false);
});

it('keeps invalid server data out of the payment settings screen', async () => {
  vi.mocked(apiRequest).mockResolvedValue({ ...settings, public_plans: [{ ...settings.public_plans[0], vat_cents: 0 }] });
  await expect(getPlatformBillingSettings()).rejects.toThrow('onvolledig of sluiten niet aan');
});

it.each(['tenant', 'impersonation', 'support'])('does not request or expose platform settings during %s context', (mode) => {
  if (mode === 'tenant') context.permitted = false;
  if (mode === 'impersonation') context.impersonating = true;
  if (mode === 'support') useSupportSessionStore.getState().start({ id: 'support-a', tenant_id: 'customer-a', tenant_name: 'Supportklant', mode: 'read_only', expires_at: '2099-01-01T00:00:00Z' });
  renderSettings();
  expect(apiRequest).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Opnieuw controleren' })).not.toBeInTheDocument();
  expect(screen.queryByText('Gegevens laden…')).not.toBeInTheDocument();
});

it('removes previously cached seller details immediately when a support session starts', async () => {
  renderSettings();
  await screen.findByDisplayValue('Verkoper BV');
  vi.mocked(apiRequest).mockClear();
  act(() => useSupportSessionStore.getState().start({ id: 'support-a', tenant_id: 'customer-a', tenant_name: 'Supportklant', mode: 'read_only', expires_at: '2099-01-01T00:00:00Z' }));
  expect(screen.queryByDisplayValue('Verkoper BV')).not.toBeInTheDocument();
  expect(apiRequest).not.toHaveBeenCalled();
});
