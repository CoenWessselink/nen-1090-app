import { describe, expect, it } from 'vitest';
import { normalizeAuthRedirectTarget, readBillingSelection, resolveLoginDestination } from '@/features/auth/auth-utils';

describe('checkout survives sign in', () => {
  it('uses the URL destination for a direct marketing login and keeps the selected subscription and language', () => {
    const next = '/billing?billing_cycle=yearly&seats=7';
    expect(resolveLoginDestination('?next=' + encodeURIComponent(next) + '&lang=de', '/dashboard')).toBe(next + '&lang=de');
  });
  it('preserves the protected payment return, including a reference and filters', () => {
    expect(resolveLoginDestination('?lang=en', '/billing/success?payment_id=123')).toBe('/billing/success?payment_id=123&lang=en');
  });
  it.each(['nl','de','en'])('returns a public %s checkout to the owned marketing host', lang => {
    const target = `/${lang}/checkout/?payment_id=123`;
    expect(normalizeAuthRedirectTarget(target)).toBe('https://weldinspectpro.com' + target);
    expect(normalizeAuthRedirectTarget('https://weldinspectpro.com' + target)).toBe('https://weldinspectpro.com' + target);
  });
  it.each(['https://outside.invalid/nl/checkout/', 'https://weldinspectpro.com.outside.invalid/nl/checkout/', 'https://weldinspectpro.com@outside.invalid/nl/checkout/', 'https://weldinspectpro.com/private/', '/billing/../login', '/billing/%2e%2e/login', '/forgot-password/', 'javascript:alert(1)', '/not-a-route'])('rejects unsafe, looping or unavailable destination %s', target => {
    expect(normalizeAuthRedirectTarget(target)).toBe('/dashboard');
  });
  it('preserves the ordinary application route', () => {
    expect(resolveLoginDestination('', '/projecten/p-4/lassen?status=open#las-2')).toBe('/projecten/p-4/lassen?status=open#las-2');
  });
  it('validates purchase preselection without changing any price or accepting consent', () => {
    expect(readBillingSelection('?seats=4&cycle=yearly')).toEqual({seats:4,cycle:'yearly'});
    for (const seats of ['-1','0','1001','1.5','2e2','not-a-number']) expect(readBillingSelection('?seats='+seats+'&cycle=unsafe')).toEqual({});
  });
});
