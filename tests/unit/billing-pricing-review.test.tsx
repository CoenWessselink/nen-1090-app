import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ApiError, apiRequest } from '@/api/client';
import BillingPage from '@/features/billing/BillingPage';
import { setLanguage, type Language } from '@/i18n/language';
import { t } from '@/i18n';
import { catalogueCases, cataloguePlansFixture, catalogueQuoteFixture, trialBillingFixture } from '../fixtures/billing-catalogue';

vi.mock('@/api/client', async original => ({ ...(await original<typeof import('@/api/client')>()), apiRequest: vi.fn() }));
vi.mock('@/features/billing/PaymentMethods', () => ({ PaymentMethods: () => null }));
const clients: QueryClient[] = [];
const messages: Record<Language, string> = {
  nl: 'Het tarief van uw eerdere aanvraag moet worden bevestigd. Neem contact op met info@weldinspectpro.com en vermeld uw bedrijf. Vernieuw daarna dit overzicht en controleer het bedrag opnieuw.',
  en: 'The price for your earlier request needs confirmation. Contact info@weldinspectpro.com and include your company name. Then refresh this overview and review the amount again.',
  de: 'Der Preis Ihrer früheren Anfrage muss bestätigt werden. Kontaktieren Sie info@weldinspectpro.com und nennen Sie Ihr Unternehmen. Aktualisieren Sie danach diese Übersicht und prüfen Sie den Betrag erneut.',
};

afterEach(() => { cleanup(); clients.splice(0).forEach(client => client.clear()); vi.resetAllMocks(); setLanguage('nl', false); });

describe.each(['plans', 'preview'] as const)('pricing review reported by %s', stage => {
  it.each(['nl', 'en', 'de'] as const)('offers a translated contact action and fresh amount review in %s', async language => {
    setLanguage(language, false);
    window.history.replaceState({}, '', `/billing?lang=${language}`);
    let reviewRequired = true;
    const failure = new ApiError(messages.nl, 409, { detail: { code: 'BILLING_PRICING_REVIEW_REQUIRED', message: messages.nl, support_email: 'info@weldinspectpro.com' } });
    vi.mocked(apiRequest).mockImplementation(async path => {
      if (path === '/billing/current') return { ...trialBillingFixture(), tenant_status: 'pending_payment', access_mode: 'billing_only' };
      if (path === '/billing/customer/plans') {
        if (reviewRequired && stage === 'plans') throw failure;
        return cataloguePlansFixture();
      }
      if (path === '/billing/preview') {
        if (reviewRequired) throw failure;
        return catalogueQuoteFixture(catalogueCases[0]);
      }
      throw new Error('Unexpected API action: ' + path);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(client);
    render(<MemoryRouter initialEntries={[`/billing?lang=${language}`]}><QueryClientProvider client={client}><BillingPage /></QueryClientProvider></MemoryRouter>);
    const user = userEvent.setup();
    if (stage === 'preview') await user.click(await screen.findByRole('button', { name: t('Bedrag controleren') }));
    expect(await screen.findByText(messages[language])).toBeVisible();
    expect(screen.getByRole('link', { name: t('Tarief laten bevestigen') })).toHaveAttribute('href', 'mailto:info@weldinspectpro.com?subject=WeldInspectPro%20tariefcontrole');
    expect(screen.queryByRole('heading', { name: t('Controleer uw keuze') })).not.toBeInTheDocument();
    expect(vi.mocked(apiRequest).mock.calls.some(([path]) => path.includes('/checkout'))).toBe(false);

    // After an administrator confirms the source, the customer fetches a fresh
    // quote and must review/accept it. The error never starts a payment itself.
    reviewRequired = false;
    if (stage === 'plans') await user.click(screen.getByRole('button', { name: t('Opnieuw proberen') }));
    await user.click(await screen.findByRole('button', { name: t('Bedrag controleren') }));
    expect(await screen.findByRole('heading', { name: t('Controleer uw keuze') })).toBeVisible();
    expect(screen.queryByRole('link', { name: t('Tarief laten bevestigen') })).not.toBeInTheDocument();
    expect(vi.mocked(apiRequest).mock.calls.some(([path]) => path.includes('/checkout'))).toBe(false);
  });
});
