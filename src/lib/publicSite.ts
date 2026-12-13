// The apex pages.dev deployment is production. Branch and version previews
// stay on the paired test site for signup, demo and checkout navigation.
export function isAppPreview(hostname = typeof window !== 'undefined' ? window.location.hostname : '') {
  return /^[a-z0-9-]+\.nen-1090-app\.pages\.dev$/i.test(hostname);
}

export const previewSite = 'https://qa-910-1312.nen1090-marketing.pages.dev';

export function marketingUrl(page: 'home' | 'trial' | 'pricing', language: string) {
  const lang = language === 'nl' || language === 'de' ? language : 'en';
  const base = isAppPreview() ? previewSite : 'https://weldinspectpro.com';
  const prefix = lang === 'en' ? '/' : '/' + lang + '/';
  const slug = page === 'home' ? '' : page === 'pricing' && lang === 'nl' ? 'prijzen' : page;
  return base + prefix + slug + '?lang=' + lang;
}
