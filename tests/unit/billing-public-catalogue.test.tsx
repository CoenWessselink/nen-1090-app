import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { apiRequest } from '@/api/client';
import { billingQuoteSchema, getBillingPlans } from '@/api/billing';
import BillingPage from '@/features/billing/BillingPage';
import { money } from '@/features/superadmin/customers/customer-ui';
import { t } from '@/i18n';
import { setLanguage } from '@/i18n/language';
import { catalogueCases, cataloguePlansFixture, catalogueQuoteFixture, trialBillingFixture } from '../fixtures/billing-catalogue';

vi.mock('@/api/client', async (original) => ({
  ...(await original<typeof import('@/api/client')>()), apiRequest: vi.fn(),
}));
vi.mock('@/features/billing/PaymentMethods', () => ({ PaymentMethods: () => null }));

const clients: QueryClient[] = [];
beforeEach(() => { window.history.replaceState({}, '', '/billing'); setLanguage('nl', false); });
afterEach(() => {
  cleanup(); clients.splice(0).forEach(client => client.clear());
  setLanguage('nl', false); vi.resetAllMocks();
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return render(<MemoryRouter><QueryClientProvider client={client}><BillingPage /></QueryClientProvider></MemoryRouter>);
}

function legacyQuote(source: 'tenant' | 'configured') {
  // An explicit older price must remain EUR 49 excluding VAT, not be replaced
  // by the current public EUR 59 including VAT price.
  const { pricing_basis: _basis, unit_gross_cents: _gross, ...base } = catalogueQuoteFixture(catalogueCases[2]);
  return { ...base, pricing_source: source, unit_amount_cents: 4900, subtotal_cents: 98000, vat_cents: 20580, total_cents: 118580 };
}

describe('Customer pricing API contract', () => {
  it.each(catalogueCases)('accepts $seats public seats billed $cycle with the exact gross total', example => {
    const quote = catalogueQuoteFixture(example);
    expect(billingQuoteSchema.parse(quote)).toEqual(quote);
    expect(quote.unit_gross_cents * quote.seats).toBe(example.total);
    if (example.cycle === 'monthly' && example.seats === 20) {
      expect(quote.unit_amount_cents * quote.seats).toBe(97520);
      expect(quote.subtotal_cents).toBe(97521);
    }
  });

  it.each(['tenant', 'configured'] as const)('preserves the legacy %s quote and net arithmetic', source => {
    const quote = legacyQuote(source);
    expect(billingQuoteSchema.parse(quote)).toEqual(quote);
    expect(billingQuoteSchema.parse({ ...quote, pricing_basis: 'net' }).total_cents).toBe(118580);
    expect(billingQuoteSchema.safeParse({ ...quote, subtotal_cents: 98001, total_cents: 118581 }).success).toBe(false);
  });

  it.each([
    ['missing gross unit', { unit_gross_cents: undefined }],
    ['missing basis', { pricing_basis: undefined }],
    ['net basis', { pricing_basis: 'net' }],
    ['gross unit does not multiply to the total', { unit_gross_cents: 5901 }],
    ['quantity does not match', { seats: 19 }],
    ['subtotal and VAT do not reconcile', { subtotal_cents: 97520 }],
    ['total does not match', { total_cents: 118001 }],
    ['negative gross unit', { unit_gross_cents: -5900 }],
    ['fractional gross unit', { unit_gross_cents: 5900.5 }],
    ['gross fields attached to tenant source', { pricing_source: 'tenant' }],
    ['gross fields attached to configured source', { pricing_source: 'configured' }],
  ])('rejects malformed public quote: %s', (_name, change) => {
    expect(billingQuoteSchema.safeParse({ ...catalogueQuoteFixture(catalogueCases[2]), ...change }).success).toBe(false);
  });

  it('preserves public gross fields in the available plans response', async () => {
    const plans = cataloguePlansFixture();
    vi.mocked(apiRequest).mockResolvedValue(plans);
    await expect(getBillingPlans()).resolves.toEqual(plans);
  });

  it('keeps legacy configured, tenant and unavailable plans compatible without invented gross fields', async () => {
    const plans = { ...cataloguePlansFixture(), plans: [
      { billing_cycle: 'monthly', unit_amount_cents: 4900, pricing_source: 'tenant' },
      { billing_cycle: 'yearly', unit_amount_cents: 49900, pricing_source: 'configured' },
      { billing_cycle: 'yearly', unit_amount_cents: null, pricing_source: 'unavailable' },
    ] };
    vi.mocked(apiRequest).mockResolvedValue(plans);
    await expect(getBillingPlans()).resolves.toEqual(plans);
  });

  it.each([
    { unit_gross_cents: undefined }, { pricing_basis: undefined }, { pricing_basis: 'net' },
    { unit_gross_cents: -1 }, { unit_amount_cents: null }, { pricing_source: 'configured' },
  ])('rejects a malformed gross plan %j', async change => {
    const plans = cataloguePlansFixture();
    vi.mocked(apiRequest).mockResolvedValue({ ...plans, plans: [{ ...plans.plans[0], ...change }] });
    await expect(getBillingPlans()).rejects.toThrow('onvolledig');
  });
});

describe('Customer price review', () => {
  for (const language of ['nl', 'de', 'en'] as const) {
    it.each(catalogueCases.filter(example => example.seats === 20))(`shows the exact inclusive price and orders the reviewed $cycle total in ${language}`, async example => {
      setLanguage(language, false);
      window.history.replaceState({}, '', `/billing?seats=20&cycle=${example.cycle}&lang=${language}`);
      const quote = catalogueQuoteFixture(example);
      vi.mocked(apiRequest).mockImplementation(async path => {
        if (path === '/billing/current') return trialBillingFixture();
        if (path === '/billing/customer/plans') return cataloguePlansFixture();
        if (path === '/billing/preview') return quote;
        throw new Error('Controlled fixture: no provider request');
      });
      const user = userEvent.setup();
      const { container } = renderPage();
      await user.click(await screen.findByRole('button', { name: t('Bedrag controleren') }));
      expect(apiRequest).toHaveBeenCalledWith('/billing/preview', { method: 'POST',
        body: JSON.stringify({ seats: 20, billing_cycle: example.cycle }) });
      const unit = container.querySelector('.customer-review .customer-summary > div:nth-child(2) dd')!;
      expect(unit.textContent).toBe(`20 × ${money(example.unitGross, 'EUR')}${t('Inclusief btw')}`);
      expect(container.querySelector('.customer-review .customer-summary > div:last-child dd')!.textContent).toBe(money(example.total, 'EUR'));
      const pay = screen.getByRole('button', { name: /Mollie/ });
      expect(pay).toBeDisabled();
      for (const checkbox of screen.getAllByRole('checkbox')) await user.click(checkbox);
      await user.click(pay);
      await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/billing/checkout/trial-upgrade', expect.anything()));
      const request = vi.mocked(apiRequest).mock.calls.find(([path]) => path === '/billing/checkout/trial-upgrade')![1]!;
      expect(JSON.parse(request.body as string)).toMatchObject({ seats: 20, billing_cycle: example.cycle,
        expected_total_cents: example.total, expected_revision: 1, language,
        accepted_terms: true, accepted_recurring_payment: true, accepted_business_order: true });
    });
  }

  it.each(['tenant', 'configured'] as const)('keeps %s contract pricing visibly exclusive of VAT', async source => {
    window.history.replaceState({}, '', '/billing?seats=20&cycle=monthly');
    const quote = legacyQuote(source);
    vi.mocked(apiRequest).mockImplementation(async path => {
      if (path === '/billing/current') return trialBillingFixture();
      if (path === '/billing/customer/plans') return { ...cataloguePlansFixture(), plans: [{ billing_cycle: 'monthly', unit_amount_cents: 4900, pricing_source: source }] };
      if (path === '/billing/preview') return quote;
      throw new Error(`Unexpected fixture path: ${path}`);
    });
    const user = userEvent.setup();
    const { container } = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Bedrag controleren' }));
    expect(container.querySelector('.customer-review .customer-summary > div:nth-child(2) dd')!.textContent).toBe(`20 × ${money(4900, 'EUR')}Exclusief btw`);
    expect(container.querySelector('.customer-review .customer-summary > div:last-child dd')!.textContent).toBe(money(118580, 'EUR'));
    expect(screen.queryByText('Inclusief btw')).not.toBeInTheDocument();
  });
});
