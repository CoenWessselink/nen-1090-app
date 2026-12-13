import type { AccessMethod } from '@/api/auth';
import { getLanguage } from '@/i18n/language';
import { resolveLoginDestination } from './auth-utils';

export function accessSignInUrl(
  method: AccessMethod,
  response: { state: string; login_path: string },
  search: string,
  from?: string,
): string {
  // Neither API configuration nor incoming query strings can redirect this
  // browser to an arbitrary host or expose a token in a continuation URL.
  if (!['google', 'passkeys'].includes(method) || response.login_path !== '/auth/access/' + method
      || !/^[A-Za-z0-9_-]{43}$/.test(response.state)) throw new Error('Invalid sign-in continuation');
  const query = new URLSearchParams({ state: response.state, lang: getLanguage(), next: resolveLoginDestination(search, from) });
  return response.login_path + '?' + query;
}
