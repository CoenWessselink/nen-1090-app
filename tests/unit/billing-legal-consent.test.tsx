import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { createTenantBillingCheckout, getBillingPlans, getTenantBillingPreview, getTenantBillingStatus, checkoutPayload, paymentSchema, type BillingQuote, type CustomerBillingStatus } from '@/api/billing';
import { legalSetSchema } from '@/api/legal';
import BillingPage from '@/features/billing/BillingPage';
import { OrderConfirmationDetails } from '@/features/billing/OrderConfirmationDetails';
import { legalFixture } from '../fixtures/legal';
import { t } from '@/i18n';
import { setLanguage } from '@/i18n/language';

vi.mock('@/api/billing', async (original) => ({
  ...(await original<typeof import('@/api/billing')>()),
  createTenantBillingCheckout: vi.fn(), getBillingPlans: vi.fn(), getTenantBillingPreview: vi.fn(), getTenantBillingStatus: vi.fn(),
}));
vi.mock('@/features/billing/PaymentMethods', () => ({ PaymentMethods: () => null }));
const tenantId = 'c41b1ed3-1d5e-4411-a769-89e70e22bc46';
const legal = legalFixture();
const current: CustomerBillingStatus = {
  ok: true, tenant_id: tenantId, tenant_name: 'UI-contractcontrole', tenant_status: 'trial', access_mode: 'full_access', revision: 1, users_count: 1,
  subscription: { plan_code: 'professional', plan_name: 'Professional', status: 'trial', seats: 1, amount_cents: null, currency: 'EUR', billing_cycle: 'monthly', current_period_start: null, current_period_end: null, trial_ends_at: null, provider_subscription_id: null, revision: 1 },
};
const quote: BillingQuote = { ok: true, seats: 1, billing_cycle: 'monthly', plan_code: 'professional', plan_name: 'Professional', unit_amount_cents: 4876, subtotal_cents: 4876, vat_percent: 21, vat_cents: 1024, total_cents: 5900, currency: 'EUR', pricing_source: 'configured', revision: 1, legal };
const clients: QueryClient[] = [];
function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return render(<MemoryRouter><QueryClientProvider client={client}><BillingPage /></QueryClientProvider></MemoryRouter>);
}
beforeEach(() => {
  window.history.replaceState({}, '', '/billing');
  setLanguage('nl', false);
  vi.mocked(getTenantBillingStatus).mockResolvedValue(current);
  vi.mocked(getTenantBillingPreview).mockResolvedValue(quote);
  vi.mocked(getBillingPlans).mockResolvedValue({ ok: true, plans: [], terms_url: legal.documents[0].url, checkout_configured: true, revision: 1, legal });
});
afterEach(() => { cleanup(); clients.splice(0).forEach((client) => client.clear()); setLanguage('nl', false); vi.resetAllMocks(); });

describe('Version-bound legal acceptance', () => {
  it('keeps a known receipt out of checkout and permits a fresh reviewed request only after its terminal status', async () => {
    const user = userEvent.setup();
    const paymentId = 'f190f9fe-561c-446d-9cea-542ee8ddec3b';
    vi.mocked(createTenantBillingCheckout).mockRejectedValue(new ApiError('Check the existing request', 502, {
      detail: { code: 'PROVIDER_RESPONSE_UNCONFIRMED', payment_id: paymentId },
    }));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Bedrag controleren' }));
    for (const name of [/Ik bestel voor mijn beroep/, /Ik ga akkoord/, /Ik geef toestemming/]) await user.click(screen.getByRole('checkbox', { name }));
    await user.click(screen.getByRole('button', { name: /Betaal.*via Mollie/ }));
    expect(await screen.findByRole('link', { name: 'Controleer dit betaalverzoek' })).toHaveAttribute('href', `/billing/success?payment_id=${paymentId}&lang=nl`);
    expect(screen.queryByRole('button', { name: /Betaal.*via Mollie/ })).not.toBeInTheDocument();
    const original = vi.mocked(createTenantBillingCheckout).mock.calls[0][0];
    await act(() => {
      clients[0].setQueryData(['billing-status'], { ...current, latest_payment: {
        ok: true, payment_id: paymentId, status: 'expired', checkout_url: null, amount_cents: 5900,
        currency: 'EUR', seats: 1, billing_cycle: 'monthly', error_code: null, provider_subscription_ready: false,
      } });
    });
    await user.click(await screen.findByRole('button', { name: 'Bedrag controleren' }));
    expect(screen.getAllByRole('checkbox').every(item => !(item as HTMLInputElement).checked)).toBe(true);
    vi.mocked(createTenantBillingCheckout).mockRejectedValue(new Error('Controlled second attempt'));
    for (const name of [/Ik bestel voor mijn beroep/, /Ik ga akkoord/, /Ik geef toestemming/]) await user.click(screen.getByRole('checkbox', { name }));
    await user.click(screen.getByRole('button', { name: /Betaal.*via Mollie/ }));
    await waitFor(() => expect(createTenantBillingCheckout).toHaveBeenCalledTimes(2));
    const next = vi.mocked(createTenantBillingCheckout).mock.calls[1][0];
    expect(next.request_key).not.toBe(original.request_key);
    expect(next.expected_total_cents).toBe(original.expected_total_cents);
  });

  it.each([['nl', 'nl'], ['de', 'de'], ['en', 'en'], ['unsupported', 'nl']] as const)('requires separate choices and preserves the %s order language as %s', async (selected, language) => {
    window.history.replaceState({}, '', `/billing?lang=${selected}`);
    setLanguage(language, false);
    const user = userEvent.setup();
    vi.mocked(createTenantBillingCheckout).mockRejectedValue(new Error('Controlled fixture: no provider request'));
    renderPage();
    await user.click(await screen.findByRole('button', { name: t('Bedrag controleren') }));
    const pay = await screen.findByRole('button', { name: /Mollie/ });
    expect(pay).toBeDisabled();
    expect(screen.getAllByRole('link').some(link => link.getAttribute('href') === legal.documents[0].download_url)).toBe(true);
    await user.click(screen.getByRole('checkbox', { name: new RegExp(t('Ik ga akkoord met')) }));
    await user.click(screen.getByRole('checkbox', { name: new RegExp(t('Ik geef toestemming voor een terugkerende betaling van')) }));
    expect(pay).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: t('Ik bestel voor mijn beroep of bedrijf en ben bevoegd om deze organisatie te vertegenwoordigen.') }));
    await user.click(pay);
    await waitFor(() => expect(createTenantBillingCheckout).toHaveBeenCalledTimes(1));
    expect(createTenantBillingCheckout).toHaveBeenCalledWith(expect.objectContaining({ accepted_business_order: true, accepted_terms: true, accepted_recurring_payment: true, accepted_legal_version: legal.version, accepted_legal_digest: legal.manifest_sha256, expected_total_cents: 5900, language }));
    expect(checkoutPayload(vi.mocked(createTenantBillingCheckout).mock.calls[0][0]).language).toBe(language);
    await screen.findByText('Controlled fixture: no provider request');
    window.history.replaceState({}, '', `/billing?lang=${language === 'de' ? 'en' : 'de'}`);
    await act(() => setLanguage(language === 'de' ? 'en' : 'de', false));
    await user.click(pay);
    await waitFor(() => expect(createTenantBillingCheckout).toHaveBeenCalledTimes(2));
    expect(vi.mocked(createTenantBillingCheckout).mock.calls[1][0].request_key).toBe(vi.mocked(createTenantBillingCheckout).mock.calls[0][0].request_key);
    expect(vi.mocked(createTenantBillingCheckout).mock.calls[1][0].language).toBe(language);
    expect(vi.mocked(createTenantBillingCheckout).mock.calls[1][0]).toEqual(vi.mocked(createTenantBillingCheckout).mock.calls[0][0]);
  });
  it('clears every choice after a stale legal version instead of silently accepting the replacement', async () => {
    const user = userEvent.setup();
    vi.mocked(createTenantBillingCheckout).mockRejectedValue(new ApiError('Changed', 409, { code: 'BILLING_LEGAL_CHANGED' }));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Bedrag controleren' }));
    for (const name of [/Ik bestel voor mijn beroep/, /Ik ga akkoord/, /Ik geef toestemming/]) await user.click(await screen.findByRole('checkbox', { name }));
    await user.click(screen.getByRole('button', { name: /Betaal.*via Mollie/ }));
    await screen.findByText(/De voorwaarden bij deze bestelling zijn gewijzigd/);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    vi.mocked(getTenantBillingPreview).mockResolvedValue({ ...quote, legal: legalFixture('2026-12-03.2') });
    await user.click(screen.getByRole('button', { name: 'Bedrag controleren' }));
    await screen.findByText(/Versie 2026-12-03.2/);
    expect(screen.getAllByRole('checkbox').every((checkbox) => !(checkbox as HTMLInputElement).checked)).toBe(true);
    expect(screen.getByRole('button', { name: /Betaal.*via Mollie/ })).toBeDisabled();
    vi.mocked(createTenantBillingCheckout).mockRejectedValue(new Error('Controlled fixture: new consent request'));
    for (const name of [/Ik bestel voor mijn beroep/, /Ik ga akkoord/, /Ik geef toestemming/]) await user.click(screen.getByRole('checkbox', { name }));
    await user.click(screen.getByRole('button', { name: /Betaal.*via Mollie/ }));
    await waitFor(() => expect(createTenantBillingCheckout).toHaveBeenCalledTimes(2));
    const [oldAttempt, newAttempt] = vi.mocked(createTenantBillingCheckout).mock.calls.map(call => call[0]);
    expect(newAttempt.accepted_legal_version).toBe('2026-12-03.2');
    expect(newAttempt.request_key).not.toBe(oldAttempt.request_key);
  });
  it('blocks purchase when the legal bundle is unconfigured while still making published documents readable', async () => {
    const user = userEvent.setup();
    vi.mocked(getTenantBillingPreview).mockResolvedValue({ ...quote, legal: { ...legal, configured: false } });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Bedrag controleren' }));
    expect(await screen.findByRole('button', { name: /Betaal.*via Mollie/ })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Ik bestel voor mijn beroep/ })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Algemene voorwaarden WeldInspectPro' })).toHaveAttribute('href', legal.documents[0].url);
    expect(createTenantBillingCheckout).not.toHaveBeenCalled();
  });
  it('rejects missing business consent, version and document digest at the request boundary', () => {
    const body = { seats: 1, billing_cycle: 'monthly' as const, expected_revision: 1, expected_total_cents: 5900, request_key: crypto.randomUUID(), accepted_terms: true, accepted_business_order: true, accepted_recurring_payment: true, accepted_legal_version: legal.version!, accepted_legal_digest: legal.manifest_sha256! };
    expect(checkoutPayload(body)).toEqual({ ...body, language: 'nl' });
    expect(() => checkoutPayload({ ...body, accepted_business_order: false })).toThrow();
    expect(() => checkoutPayload({ ...body, accepted_legal_version: '' })).toThrow();
    expect(() => checkoutPayload({ ...body, accepted_legal_digest: 'not-a-digest' })).toThrow();
  });
  it('rejects missing DPA, a substituted domain, or document links for another version', () => {
    expect(legalSetSchema.safeParse(legal).success).toBe(true);
    expect(legalSetSchema.safeParse({ ...legal, documents: legal.documents.filter((document) => document.id !== 'dpa') }).success).toBe(false);
    expect(legalSetSchema.safeParse({ ...legal, manifest_url: 'https://unrelated.example/legal/versions/2026-12-03.1/manifest.json' }).success).toBe(false);
    expect(legalSetSchema.safeParse({ ...legal, version: '2026-12-03.2' }).success).toBe(false);
  });
  it('does not fabricate accepted terms for a historical payment', () => {
    const { container } = render(<OrderConfirmationDetails payment={{ ok: true, payment_id: tenantId, status: 'paid', checkout_url: null, amount_cents: 5900, currency: 'EUR', seats: 1, billing_cycle: 'monthly', error_code: null, provider_subscription_ready: true }} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('rejects acceptance evidence for a different order or document set', () => {
    const acceptance = { version: legal.version, manifest_sha256: legal.manifest_sha256, accepted_at: '2026-12-03T10:00:00Z', order_id: tenantId, accepted_quote_sha256: 'd'.repeat(64), accepted_terms: true, accepted_business_order: true, accepted_recurring_payment: true };
    const payment = { ok: true, payment_id: tenantId, status: 'paid', checkout_url: null, amount_cents: 5900, currency: 'EUR', seats: 1, billing_cycle: 'monthly', error_code: null, provider_subscription_ready: false, legal, legal_acceptance: acceptance };
    expect(paymentSchema.safeParse(payment).success).toBe(true);
    expect(paymentSchema.safeParse({ ...payment, legal_acceptance: { ...acceptance, order_id: crypto.randomUUID() } }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...payment, legal_acceptance: { ...acceptance, manifest_sha256: 'e'.repeat(64) } }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...payment, legal: null }).success).toBe(false);
  });
});
