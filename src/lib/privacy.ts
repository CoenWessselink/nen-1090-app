const CHOICE_COOKIE = 'wip_privacy_choice';

export function analyticsConsentGranted(): boolean {
  if (typeof document === 'undefined') return false;
  const choices = document.cookie.split(';').map((part) => part.trim())
    .filter((part) => part.startsWith(`${CHOICE_COOKIE}=`))
    .map((part) => part.slice(CHOICE_COOKIE.length + 1));
  // An old host-only rejection must not be overridden by a domain-wide choice.
  return choices.length > 0 && choices.every((choice) => choice === 'v1.accept');
}

export function clearUnconsentedAnalyticsIdentifiers(): void {
  if (typeof document === 'undefined' || analyticsConsentGranted()) return;
  try { localStorage.removeItem('wip_visitor'); } catch { /* Storage can be disabled. */ }
  const names = document.cookie.split(';').map((part) => part.trim().split('=')[0])
    .filter((name) => name === 'wip_visitor' || name === '_ga' || name.startsWith('_ga_'));
  const domains = window.location.hostname === 'weldinspectpro.com' || window.location.hostname.endsWith('.weldinspectpro.com')
    ? ['', '; Domain=weldinspectpro.com'] : [''];
  for (const name of names) {
    for (const domain of domains) {
      document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}${domain}`;
    }
  }
}
