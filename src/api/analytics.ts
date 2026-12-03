import { apiRequest } from '@/api/client';
import { analyticsConsentGranted, clearUnconsentedAnalyticsIdentifiers } from '@/lib/privacy';

function getVisitorKey(): string | undefined {
  try {
    const existing = localStorage.getItem('wip_visitor');
    if (existing) return existing;
    const v = crypto.randomUUID();
    localStorage.setItem('wip_visitor', v);
    return v;
  } catch {
    return undefined;
  }
}

export function trackEvent(eventName: string, metadata?: Record<string, unknown>) {
  if (!analyticsConsentGranted()) {
    clearUnconsentedAnalyticsIdentifiers();
    return Promise.resolve(undefined);
  }
  const visitor = getVisitorKey();
  return apiRequest('/analytics/events', {
    method: 'POST',
    headers: {
      ...(visitor ? { 'x-wip-visitor': visitor } : {}),
      'x-wip-path': window.location.pathname,
      'X-WIP-Analytics-Consent': 'v1',
    },
    body: JSON.stringify({
      event_name: eventName,
      path: window.location.pathname,
      metadata: metadata || {},
    }),
  }).catch(() => undefined);
}

export function getPricingExperiment() {
  if (!analyticsConsentGranted()) {
    clearUnconsentedAnalyticsIdentifiers();
    return Promise.resolve({ ok: true, success: true, tracked: false, experiment_key: null, variant: null, variant_key: null, config: {}, trial_days: 14 });
  }
  const visitor = getVisitorKey();
  return apiRequest('/growth/experiments/pricing', {
    method: 'GET',
    headers: {
      ...(visitor ? { 'x-wip-visitor': visitor } : {}),
      'X-WIP-Analytics-Consent': 'v1',
    },
  });
}

export function getTrialStatus() {
  return apiRequest('/growth/trial/status');
}

export function getConversionSummary() {
  return apiRequest('/analytics/conversion-summary');
}
