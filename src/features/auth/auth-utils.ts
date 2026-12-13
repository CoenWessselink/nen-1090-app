import { isAppPreview, previewSite } from '@/lib/publicSite';
import { t, translateSystemMessage } from '@/i18n';
import { getLanguage } from '@/i18n/language';
export function getPasswordStrength(
  password: string,
): 'Zwak' | 'Redelijk' | 'Sterk' {
  const score = [
    password.length >= 8,
    /[A-Z]/.test(password),
    /[0-9]/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ].filter(Boolean).length;
  if (score >= 4 && password.length >= 12) return 'Sterk';
  if (score >= 2 && password.length >= 8) return 'Redelijk';
  return 'Zwak';
}

export function normalizeAuthRedirectTarget(input?: string | null): string {
  if (!input || typeof input !== 'string') return '/dashboard';
  if (input.startsWith('//')) return '/dashboard';
  if (
    Array.from(input).some(
      (char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 92,
    ) ||
    /%5c|%0[ad]|%00/i.test(input)
  )
    return '/dashboard';

  let url: URL;
  try { url = new URL(input, 'https://app.weldinspectpro.com'); }
  catch { return '/dashboard'; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return '/dashboard';
  const rawPath = input.replace(/^https:\/\/[^/]+/i, '').split(/[?#]/)[0];
  if (/(?:^|\/)\.{1,2}(?:\/|$)|%2e|%2f/i.test(rawPath)) return '/dashboard';
  const pathOnly = url.pathname.replace(/\/+$/, '') || '/';
  const checkout = /^\/(?:nl\/|en\/|de\/)?checkout$/.test(pathOnly);
  if (checkout && isAppPreview() && (
    url.origin === previewSite || ['weldinspectpro.com', 'www.weldinspectpro.com', 'app.weldinspectpro.com'].includes(url.hostname)
  )) return previewSite + url.pathname + url.search + url.hash;
  if (['weldinspectpro.com', 'www.weldinspectpro.com'].includes(url.hostname)) {
    return checkout ? url.href : '/dashboard';
  }
  if (url.hostname !== 'app.weldinspectpro.com') return '/dashboard';
  // Public checkout belongs to the marketing host, never to the SPA host.
  if (checkout) return 'https://weldinspectpro.com' + url.pathname + url.search + url.hash;
  const blocked = new Set([
    '/login',
    '/logout',
    '/forgot-password',
    '/reset-password',
    '/activate-account',
    '/activate',
    '/set-password',
  ]);
  if (blocked.has(pathOnly || '')) return '/dashboard';
  if (!/^\/(?:dashboard|projecten|projects|rapportage|reports|settings-v2|instellingen|planning|billing|beheer|superadmin|help|change-password)(?:\/|$)/.test(pathOnly)) return '/dashboard';
  return url.pathname + url.search + url.hash;
}

export function resolveLoginDestination(search: string, from?: string | null): string {
  const query = new URLSearchParams(search);
  let requested = query.get('next') || query.get('return_to') || from;
  if (!requested && (query.has('billing_cycle') || query.has('cycle') || query.has('seats'))) {
    const choice = readBillingSelection(search);
    const params = new URLSearchParams();
    if (choice.cycle) params.set('billing_cycle', choice.cycle);
    if (choice.seats) params.set('seats', String(choice.seats));
    requested = '/billing' + (params.size ? '?' + params.toString() : '');
  }
  const target = normalizeAuthRedirectTarget(requested);
  const language = query.get('lang');
  if (!['nl', 'de', 'en'].includes(language || '')) return target;
  const url = new URL(target, 'https://app.weldinspectpro.com');
  url.searchParams.set('lang', language!);
  return target.startsWith('https://') ? url.href : url.pathname + url.search + url.hash;
}

export function readBillingSelection(search: string): { cycle?: 'monthly' | 'yearly'; seats?: number } {
  const params = new URLSearchParams(search);
  const cycle = params.get('billing_cycle') || params.get('cycle');
  const rawSeats = params.get('seats');
  const seats = rawSeats && /^\d{1,4}$/.test(rawSeats) ? Number(rawSeats) : NaN;
  return {
    ...(cycle === 'monthly' || cycle === 'yearly' ? { cycle } : {}),
    ...(Number.isInteger(seats) && seats >= 1 && seats <= 1000 ? { seats } : {}),
  };
}

export function authContinuationPath(path: '/login' | '/forgot-password' | '/dashboard', search: string): string {
  const params = new URLSearchParams({ lang: getLanguage() });
  const source = new URLSearchParams(search);
  if (source.has('next') || source.has('return_to') || source.has('billing_cycle') || source.has('cycle') || source.has('seats')) {
    params.set('next', resolveLoginDestination(search));
  }
  // Never carry an activation/reset token into a login URL or browser history.
  return path + '?' + params;
}

export function getFriendlyAuthErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (!(error instanceof Error)) return fallback;
  const message = (error.message || '').trim();
  if (!message) return fallback;
  if (/tenant header komt niet overeen/i.test(message)) {
    return t("Je sessie hoort bij een andere tenant. Log opnieuw in.");
  }
  if (
    /missing bearer token|invalid token|refresh token revoked|refresh token expired|invalid session/i.test(
      message,
    )
  ) {
    return t("Je sessie is niet meer geldig. Log opnieuw in.");
  }
  if (/ongeldige of verlopen resetlink/i.test(message)) {
    return t("Deze resetlink is ongeldig of verlopen. Vraag een nieuwe resetlink aan.");
  }
  if (/invalid email or password/i.test(message))
    return t("E-mailadres of wachtwoord is onjuist.");
  if (
    /activation.*expired|activation.*invalid|invalid.*activation|invalid or expired/i.test(
      message,
    )
  )
    return t("Deze link is ongeldig of verlopen. Vraag een nieuwe link aan.");
  if (/current password is incorrect/i.test(message))
    return t("Het huidige wachtwoord is onjuist.");
  if (/no access to this tenant/i.test(message))
    return t("Je hebt geen toegang tot deze organisatie.");
  return translateSystemMessage(message);
}
