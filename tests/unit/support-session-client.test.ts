import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import client, { ApiError } from '@/api/client';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import { workspaceKey } from '@/app/session/workspace';
const support = {
  id: 'f1111111-1111-4111-8111-111111111111',
  tenant_id: 'a1111111-1111-4111-8111-111111111111',
  tenant_name: 'Testbedrijf',
  mode: 'read_only' as const,
  expires_at: '2099-01-01T00:00:00Z',
};
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue(
    new Response('{}', {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  useSupportSessionStore.getState().start(support);
});
afterEach(() => {
  useSupportSessionStore.getState().clear();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});
describe('temporary read-only customer context', () => {
  it('attaches support identity only to business reads', async () => {
    await client.get('/projects');
    const request = fetchMock.mock.calls[0][1] as RequestInit;
    expect(new Headers(request.headers).get('X-Support-Session')).toBe(
      support.id,
    );
  });
  it.each([
    '/auth/me',
    '/superadmin/customers',
    '/billing/status',
    '/platform/summary',
  ])('keeps platform/auth request outside customer scope %s', async (path) => {
    await client.get(path);
    expect(
      new Headers(fetchMock.mock.calls[0][1].headers).has('X-Support-Session'),
    ).toBe(false);
  });
  it('does not send support credentials to external URLs', async () => {
    await client.get('https://files.example.invalid/a.pdf');
    expect(
      new Headers(fetchMock.mock.calls[0][1].headers).has('X-Support-Session'),
    ).toBe(false);
  });
  it('rejects writes and expired sessions before dispatch', async () => {
    await expect(
      client.post('/projects', { name: 'Forbidden' }),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).not.toHaveBeenCalled();
    useSupportSessionStore
      .getState()
      .start({ ...support, expires_at: '2000-01-01T00:00:00Z' });
    await expect(client.get('/projects')).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('separates cache identity across user, tenant and support session', () => {
    expect(
      new Set([
        workspaceKey('a', '1'),
        workspaceKey('a', '2'),
        workspaceKey('b', '1'),
        workspaceKey('a', '1', 'support'),
      ]).size,
    ).toBe(4);
  });
});
