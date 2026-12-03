import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '@/api/client';
import { getPricingExperiment, trackEvent } from '@/api/analytics';
import { analyticsConsentGranted, clearUnconsentedAnalyticsIdentifiers } from '@/lib/privacy';

vi.mock('@/api/client', () => ({ apiRequest: vi.fn().mockResolvedValue({ ok: true }) }));
function clear() {
  for (const name of ['wip_privacy_choice', 'wip_visitor', '_ga', '_ga_OLD', 'wip_access']) document.cookie = `${name}=; Path=/; Max-Age=0`;
  localStorage.removeItem('wip_visitor');
}
beforeEach(() => { clear(); vi.clearAllMocks(); });
afterEach(clear);

describe('Optional analytics consent', () => {
  it('does not create identifiers or network requests without an affirmative current choice', async () => {
    expect(analyticsConsentGranted()).toBe(false);
    await trackEvent('page_view');
    expect(await getPricingExperiment()).toMatchObject({ tracked: false, variant: null });
    expect(localStorage.getItem('wip_visitor')).toBeNull();
    expect(apiRequest).not.toHaveBeenCalled();
  });
  it('requires the current consent version and attaches explicit consent only after acceptance', async () => {
    document.cookie = 'wip_privacy_choice=v0.accept; Path=/';
    await trackEvent('page_view');
    expect(apiRequest).not.toHaveBeenCalled();
    document.cookie = 'wip_privacy_choice=v1.accept; Path=/';
    await trackEvent('page_view');
    expect(apiRequest).toHaveBeenCalledWith('/analytics/events', expect.objectContaining({ headers: expect.objectContaining({ 'X-WIP-Analytics-Consent': 'v1' }) }));
    expect(localStorage.getItem('wip_visitor')).not.toBeNull();
  });
  it('withdraws future tracking and removes legacy analytics identifiers without touching authentication', async () => {
    document.cookie = 'wip_privacy_choice=v1.reject; Path=/';
    document.cookie = 'wip_visitor=synthetic-visitor; Path=/';
    document.cookie = '_ga=synthetic-old-analytics; Path=/';
    document.cookie = '_ga_OLD=synthetic-old-analytics; Path=/';
    document.cookie = 'wip_access=synthetic-auth; Path=/';
    localStorage.setItem('wip_visitor', 'synthetic-visitor');
    clearUnconsentedAnalyticsIdentifiers();
    await trackEvent('page_view');
    expect(localStorage.getItem('wip_visitor')).toBeNull();
    expect(document.cookie).not.toContain('wip_visitor=');
    expect(document.cookie).not.toContain('_ga');
    expect(document.cookie).toContain('wip_access=');
    expect(document.cookie).toContain('wip_privacy_choice=v1.reject');
    expect(apiRequest).not.toHaveBeenCalled();
  });
});
