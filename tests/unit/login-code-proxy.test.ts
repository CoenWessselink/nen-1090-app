import { afterEach, expect, it, vi } from 'vitest';
import { onRequest } from '../../functions/api/[[path]].js';

afterEach(() => vi.unstubAllGlobals());

async function post(action: string, body: object, status: number, reply: object) {
  const fetchMock = vi.fn(async () => Response.json(reply, { status }));
  vi.stubGlobal('fetch', fetchMock);
  const env = { AZURE_API_ORIGIN: 'https://api.example.test' };
  const path = '/api/v1/auth/login-code/' + action;
  const request = new Request('https://app.example.test' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: 'nen1090_refresh=old-session' },
    body: JSON.stringify(body),
  });
  const result = await onRequest({ request, env });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(env.AZURE_API_ORIGIN + path, expect.objectContaining({ method: 'POST' }));
  expect(result.headers.get('Cache-Control')).toBe('no-store');
  expect(result.status).toBe(status);
  expect(await result.json()).toEqual(reply);
  return result.headers.get('Set-Cookie');
}

it('does not refresh or create sessions when requesting a code', async () => {
  expect(await post('request', { email: 'test@example.test' }, 202, {
    ok: true, challenge_id: 'fixture',
  })).toBeNull();
});

it.each([401, 409])('passes %i through without replaying a code or replacing cookies', async status => {
  const detail = status === 401 ? 'Expired' : { code: 'TENANT_SELECTION_REQUIRED', selection_token: 'fixture' };
  expect(await post('verify', { code: '00000042', challenge_id: 'fixture' }, status, { detail })).toBeNull();
});

it('sets normal session cookies after a successful verification', async () => {
  const cookie = await post('verify', { code: '00000042', challenge_id: 'fixture' }, 200, {
    access_token: 'access-fixture', refresh_token: 'refresh-fixture',
  });
  expect(cookie).toContain('nen1090_access=access-fixture; HttpOnly; SameSite=Lax; Path=/; Secure');
  expect(cookie).toContain('nen1090_refresh=refresh-fixture; HttpOnly; SameSite=Lax; Path=/; Secure');
});
