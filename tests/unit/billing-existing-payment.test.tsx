import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { apiRequest } from '@/api/client';
import BillingPage from '@/features/billing/BillingPage';
import { money } from '@/features/superadmin/customers/customer-ui';
import { setLanguage, type Language } from '@/i18n/language';
import { t } from '@/i18n';
import { cataloguePlansFixture, trialBillingFixture } from '../fixtures/billing-catalogue';

vi.mock('@/api/client', async original => ({ ...(await original<typeof import('@/api/client')>()), apiRequest: vi.fn() }));
vi.mock('@/features/billing/PaymentMethods', () => ({ PaymentMethods: () => null }));
const clients: QueryClient[] = [];
const receiptId = 'f190f9fe-561c-446d-9cea-542ee8ddec3b';
function payment(status: string) {
  return { ok: true, payment_id: receiptId, status, checkout_url: 'https://www.mollie.com/checkout/test-existing', amount_cents: 5900, currency: 'EUR', seats: 1, billing_cycle: 'monthly', error_code: status === 'payment_confirmed' ? 'BILLING_CONFIRMATION_PENDING' : null, provider_subscription_ready: false };
}
function current(status: string | null, source: string | undefined = 'tenant_override') {
  const trial = trialBillingFixture();
  return { ...trial, tenant_status: 'active', latest_payment: status ? payment(status) : null, subscription: {
    ...trial.subscription, plan_code: 'professional', plan_name: 'Professional', status: 'active', seats: 1,
    amount_cents: 4876, currency: 'EUR', billing_cycle: 'monthly', pricing_source: source,
  } };
}
function mount(value: ReturnType<typeof current>, language: Language = 'nl') {
  setLanguage(language, false); window.history.replaceState({}, '', `/billing?lang=${language}`);
  vi.mocked(apiRequest).mockImplementation(async path => {
    if (path === '/billing/current') return value;
    if (path === '/billing/customer/plans') return cataloguePlansFixture();
    throw new Error('Unexpected API action: ' + path);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client);
  return render(<MemoryRouter initialEntries={[`/billing?lang=${language}`]}><QueryClientProvider client={client}><BillingPage /></QueryClientProvider></MemoryRouter>);
}
beforeEach(() => { setLanguage('nl', false); });
afterEach(() => { cleanup(); clients.splice(0).forEach(client => client.clear()); vi.resetAllMocks(); setLanguage('nl', false); });

describe('resume an existing customer payment', () => {
  it.each(['prepared', 'processing', 'open', 'pending', 'authorized', 'payment_confirmed', 'reconciliation_required', 'paid'])('offers only the existing receipt while its status is %s', async status => {
    mount(current(status));
    const resume = await screen.findByRole('link', { name: 'Controleer dit betaalverzoek' });
    expect(resume).toHaveAttribute('href', `/billing/success?payment_id=${receiptId}&lang=nl`);
    expect(screen.queryByRole('heading', { name: 'Abonnement activeren' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bedrag controleren' })).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(vi.mocked(apiRequest).mock.calls.some(([path]) => path === '/billing/preview' || path.includes('/checkout'))).toBe(false);
  });

  it.each(['nl', 'de', 'en'] as const)('shows confirmed payment and the original status link in %s', async language => {
    mount(current('payment_confirmed'), language);
    expect(await screen.findByRole('heading', { name: t('Betaling bevestigd') })).toBeVisible();
    expect(screen.getByText(t('De betaling is bevestigd. De terugkerende betaalafspraak vraagt nog controle; start geen tweede betaling.'))).toBeVisible();
    expect(screen.getByRole('link', { name: t('Controleer dit betaalverzoek') })).toHaveAttribute('href', `/billing/success?payment_id=${receiptId}&lang=${language}`);
  });

  it.each(['expired', 'canceled', 'failed', null])('allows a new review after terminal status %s', async status => {
    mount(current(status));
    expect(await screen.findByRole('button', { name: 'Bedrag controleren' })).toBeEnabled();
    expect(screen.getByRole('heading', { name: 'Abonnement activeren' })).toBeVisible();
  });

  it('keeps an existing provider subscription protected from new checkout', async () => {
    const value = current('paid'); value.subscription.provider_subscription_id = 'sub_existing';
    mount(value);
    expect(await screen.findByRole('heading', { name: 'Terugkerend abonnement' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Abonnement activeren' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bedrag controleren' })).not.toBeInTheDocument();
  });
});

describe('contract amount VAT source', () => {
  it.each(['subscription', 'tenant_override'])('labels the actual %s net contract amount without converting it to a catalogue price', async source => {
    mount(current('paid', source));
    const label = await screen.findByText('Contractbedrag per maand');
    const metric = label.closest('section')!;
    expect(metric.querySelector('strong')?.textContent).toBe(money(4876, 'EUR'));
    expect(metric).toHaveTextContent('Exclusief btw');
    expect(metric.querySelector('strong')?.textContent).not.toBe(money(5900, 'EUR'));
  });
  it.each(['unavailable', 'historical_unknown', undefined])('does not claim a VAT basis when pricing source is %s', async source => {
    const value = current('paid'); value.subscription.pricing_source = source;
    mount(value);
    const label = await screen.findByText('Contractbedrag per maand');
    expect(label.closest('section')).not.toHaveTextContent('Exclusief btw');
    expect(label.closest('section')?.querySelector('strong')?.textContent).toBe(money(4876, 'EUR'));
  });
});
