import { afterEach, describe, expect, it } from 'vitest';
import { getLanguage, getLocale, languageUrl, resolveLanguage, setLanguage } from '@/i18n/language';
import { t, translateSystemMessage } from '@/i18n';
import { authContinuationPath } from '@/features/auth/auth-utils';
import { checkoutPayload } from '@/api/billing';
import { appRouteMeta } from '@/app/router/routes';
import catalog from '@/i18n/messages.json';
import { legalFixture } from '../fixtures/legal';

afterEach(() => setLanguage('nl', false));
describe('shared language contract', () => {
  it('uses explicit query, locale path, shared cookie, local preference, then Dutch', () => {
    expect(resolveLanguage('/de/login?lang=en', 'wip_language=nl', 'de')).toBe('en');
    expect(resolveLanguage('/de/login?lang=fr', 'wip_language=en', 'nl')).toBe('de');
    expect(resolveLanguage('/login', 'other=1; wip_language=en', 'de')).toBe('en');
    expect(resolveLanguage('/login', 'wip_language=fr', 'de')).toBe('de');
    expect(resolveLanguage('/login', '', 'fr')).toBe('nl');
  });
  it('updates document language, formatting and live route labels without changing data', () => {
    setLanguage('de', false);
    expect(getLanguage()).toBe('de');
    expect(document.documentElement.lang).toBe('de');
    expect(getLocale()).toBe('de-DE');
    expect(appRouteMeta.find(route => route.path === '/projecten')?.label).toBe('Projekte');
    const userProjectName = 'Opslaan <Klant & Partner>';
    expect(t('Project {value0}', { value0: userProjectName })).toBe('Projekt ' + userProjectName);
    setLanguage('en', false);
    expect(appRouteMeta.find(route => route.path === '/projecten')?.label).toBe('Projects');
    expect(t('Project {value0}', { value0: userProjectName })).toBe('Project ' + userProjectName);
  });
  it('updates already displayed application messages when the language changes', () => {
    setLanguage('de', false);
    const priorMessage = t('E-mailadres of wachtwoord is onjuist.');
    setLanguage('en', false);
    expect(translateSystemMessage(priorMessage)).toBe('The email address or password is incorrect.');
    setLanguage('nl', false);
    const dynamic = t('{value0} verwijderen mislukt', { value0: 'Klant <A&B>.pdf' });
    setLanguage('de', false);
    expect(translateSystemMessage(dynamic)).not.toBe(dynamic);
    expect(translateSystemMessage(dynamic)).toBe(t('{value0} verwijderen mislukt', { value0: 'Klant <A&B>.pdf' }));
  });
  it('decorates owned links and never decorates a foreign payment or account URL', () => {
    expect(languageUrl('https://weldinspectpro.com/de/checkout/?payment_id=abc', 'de')).toBe('https://weldinspectpro.com/de/checkout/?payment_id=abc&lang=de');
    expect(languageUrl('https://checkout.mollie.com/example', 'de')).toBe('https://checkout.mollie.com/example');
    expect(languageUrl('javascript:alert(1)', 'en')).toBe('javascript:alert(1)');
  });
  it('keeps safe checkout intent through recovery without carrying the reset token', () => {
    setLanguage('de', false);
    const link = authContinuationPath('/login', '?token=private-reset-token&next=' + encodeURIComponent('/billing?billing_cycle=yearly&seats=3'));
    const query = new URLSearchParams(link.split('?')[1]);
    expect(query.get('lang')).toBe('de');
    expect(query.get('next')).toBe('/billing?billing_cycle=yearly&seats=3');
    expect(link).not.toContain('private-reset-token');
  });
  it('sends the selected language without altering the accepted quote or consent', () => {
    setLanguage('de', false);
    const legal = legalFixture();
    const request = { seats: 3, billing_cycle: 'yearly' as const, accepted_terms: true, accepted_recurring_payment: true, accepted_business_order: true, accepted_legal_version: legal.version!, accepted_legal_digest: legal.manifest_sha256!, expected_revision: 5, expected_total_cents: 177870, request_key: '164f739d-0181-4261-8c43-e43693712dc0' };
    expect(checkoutPayload(request)).toEqual({ ...request, language: 'de' });
    expect(() => checkoutPayload({ ...request, accepted_terms: false })).toThrow();
  });
  it('has all three translations and preserves interpolation fields in every catalog entry', () => {
    for (const [source, entry] of Object.entries(catalog)) {
      const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
      for (const language of ['nl', 'de', 'en'] as const) {
        expect(entry[language], `${source}: ${language}`).toBeTruthy();
        expect(placeholders(entry[language]), `${source}: ${language}`).toEqual(placeholders(source));
      }
    }
  });
});
