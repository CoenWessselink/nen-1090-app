export type Language = 'nl' | 'de' | 'en';
export const languageNames: Record<Language, string> = { nl: 'Nederlands', de: 'Deutsch', en: 'English' };
export const languageKey = 'wip_language';
const listeners = new Set<() => void>();
const formats: Record<Language, string> = { nl: 'nl-NL', de: 'de-DE', en: 'en-GB' };
let memory: Language | undefined;

export function validLanguage(value: unknown): Language | undefined {
  return value === 'nl' || value === 'de' || value === 'en' ? value : undefined;
}

export function resolveLanguage(url: string, cookie = '', stored: string | null = null): Language {
  try {
    const parsed = new URL(url, 'https://app.weldinspectpro.com');
    const explicit = validLanguage(parsed.searchParams.get('lang'));
    const path = validLanguage(parsed.pathname.split('/')[1]);
    const cookieValue = cookie.split(';').map(part => part.trim()).find(part => part.startsWith(languageKey + '='))?.slice(languageKey.length + 1);
    return explicit || path || validLanguage(cookieValue) || validLanguage(stored) || 'nl';
  } catch { return 'nl'; }
}

export function getLanguage(): Language {
  if (typeof window === 'undefined') return memory || 'nl';
  if (memory) return memory;
  let stored: string | null = null;
  try { stored = localStorage.getItem(languageKey); } catch { /* Storage may be disabled. */ }
  return resolveLanguage(window.location.href, document.cookie, stored);
}

export function getLocale(): string { return formats[getLanguage()]; }
export function mollieLocale(): 'nl_NL' | 'de_DE' | 'en_US' {
  return { nl: 'nl_NL', de: 'de_DE', en: 'en_US' }[getLanguage()] as 'nl_NL' | 'de_DE' | 'en_US';
}

export function languageUrl(input: string, language = getLanguage()): string {
  try {
    const base = typeof window === 'undefined' ? 'https://app.weldinspectpro.com' : window.location.origin;
    const url = new URL(input, base);
    // Language decoration cannot turn a foreign URL into a trusted return URL.
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return input;
    const owned = url.origin === base || ['app.weldinspectpro.com', 'weldinspectpro.com', 'www.weldinspectpro.com'].includes(url.hostname);
    if (!owned) return input;
    url.searchParams.set('lang', language);
    return input.startsWith('/') && !input.startsWith('//') && url.origin === base ? url.pathname + url.search + url.hash : url.href;
  } catch { return input; }
}

export function setLanguage(next: Language, updateUrl = true): void {
  if (!validLanguage(next)) return;
  memory = next;
  if (typeof window !== 'undefined') {
    try { localStorage.setItem(languageKey, next); } catch { /* Cookie and URL remain available. */ }
    const ownedDomain = /^(?:app\.|www\.)?weldinspectpro\.com$/.test(location.hostname);
    document.cookie = `${languageKey}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}${ownedDomain ? '; Domain=weldinspectpro.com' : ''}`;
    document.documentElement.lang = next;
    if (updateUrl) window.history.replaceState(window.history.state, '', languageUrl(location.pathname + location.search + location.hash, next));
  }
  listeners.forEach(listener => listener());
}

export function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function initializeLanguage(): void {
  setLanguage(getLanguage(), false);
  if (typeof window === 'undefined') return;
  window.addEventListener('storage', event => {
    if (event.key === languageKey && validLanguage(event.newValue)) setLanguage(event.newValue as Language);
  });
  window.addEventListener('popstate', () => {
    const explicit = validLanguage(new URLSearchParams(location.search).get('lang'));
    if (explicit && explicit !== getLanguage()) setLanguage(explicit, false);
  });
}
