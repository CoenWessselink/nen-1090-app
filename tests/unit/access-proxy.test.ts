import { afterEach, expect, it, vi } from 'vitest';
import { onRequest } from '../../functions/api/v1/[[path]].js';
import { onRequest as legacyProxy } from '../../functions/api/[[path]].js';

afterEach(() => vi.unstubAllGlobals());

it('forwards signed identity and browser flow proof to the API while preserving its HttpOnly cookies', async () => {
  const proxyFetch = vi.fn(async () => {
    const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    headers.append('Set-Cookie', 'wip_federation_state=; Path=/api/v1/auth/access; Max-Age=0; HttpOnly; Secure');
    headers.append('Set-Cookie', 'wip_access=native-fixture; Path=/; HttpOnly; Secure');
    headers.append('Set-Cookie', 'wip_refresh=refresh-fixture; Path=/; HttpOnly; Secure');
    return new Response('{"access_token":"native-fixture"}', { headers });
  });
  vi.stubGlobal('fetch', proxyFetch);
  const request = new Request('https://app.weldinspectpro.com/api/v1/auth/access/session', {
    method: 'POST', headers: { Origin: 'https://app.weldinspectpro.com', 'Content-Type': 'application/json',
      Cookie: 'wip_federation_state=browser-proof; CF_Authorization=signed-cookie', 'Cf-Access-Jwt-Assertion': 'signed-header' },
    body: JSON.stringify({ method: 'google', state: 'x'.repeat(43) }),
  });
  const result = await onRequest({ request, env: { AZURE_API_ORIGIN: 'https://api.weld.test' }, params: { path: ['auth', 'access', 'session'] } });
  expect(proxyFetch).toHaveBeenCalledTimes(1);
  const [url, init] = proxyFetch.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://api.weld.test/api/v1/auth/access/session');
  const headers = new Headers(init.headers);
  expect(headers.get('Origin')).toBe('https://app.weldinspectpro.com');
  expect(headers.get('Cf-Access-Jwt-Assertion')).toBe('signed-header');
  expect(headers.get('Cookie')).toContain('wip_federation_state=browser-proof');
  expect(result.headers.get('Cache-Control')).toBe('no-store');
  expect(result.headers.getSetCookie()).toHaveLength(3);
  expect(result.headers.getSetCookie().every(cookie => cookie.includes('HttpOnly'))).toBe(true);
});

it.each([200, 401, 409])('the compatibility proxy never retries federation or substitutes a prior session (%i)', async status => {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  headers.append('Set-Cookie', 'wip_federation_state=; Path=/api/v1/auth/access; Max-Age=0; HttpOnly; Secure');
  const response = status === 200 ? { access_token: 'new-native', refresh_token: 'new-refresh' } : { detail: 'Not accepted' };
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(response), { status, headers }));
  vi.stubGlobal('fetch', fetchMock);
  const request = new Request('https://app.weldinspectpro.com/api/v1/auth/access/session', {
    method: 'POST', headers: { Cookie: 'nen1090_access=previous; nen1090_refresh=previous-refresh; CF_Authorization=signed-cookie',
      Authorization: 'Bearer previous', Origin: 'https://app.weldinspectpro.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'google', state: 'x'.repeat(43) }),
  });
  const result = await legacyProxy({ request, env: { AZURE_API_ORIGIN: 'https://api.weld.test' } });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(new Headers(init.headers).get('Authorization')).toBeNull();
  expect(new Headers(init.headers).get('Cookie')).toContain('CF_Authorization=signed-cookie');
  expect(result.status).toBe(status);
  expect(result.headers.getSetCookie().some(cookie => cookie.startsWith('wip_federation_state=;'))).toBe(true);
  expect(result.headers.getSetCookie().some(cookie => cookie.startsWith('nen1090_access=new-native;'))).toBe(status === 200);
  expect(result.headers.get('Cache-Control')).toBe('no-store');
});

it('preserves the start cookie even when no native session exists', async () => {
  const fetchMock = vi.fn(async () => Response.json({ state: 'x'.repeat(43), login_path: '/auth/access/google' }, {
    headers: { 'Set-Cookie': 'wip_federation_state=proof; Path=/api/v1/auth/access; HttpOnly; Secure' },
  }));
  vi.stubGlobal('fetch', fetchMock);
  const result = await legacyProxy({ request: new Request('https://app.weldinspectpro.com/api/v1/auth/access/start', {
    method: 'POST', headers: { Cookie: 'nen1090_refresh=previous-refresh', 'Content-Type': 'application/json' },
    body: '{"method":"google"}',
  }), env: { AZURE_API_ORIGIN: 'https://api.weld.test' } });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(result.headers.getSetCookie()).toEqual(['wip_federation_state=proof; Path=/api/v1/auth/access; HttpOnly; Secure']);
});
