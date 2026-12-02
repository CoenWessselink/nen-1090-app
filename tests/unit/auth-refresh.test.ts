import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest } from '@/api/client';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';

const fetchMock = vi.fn();

function response(body: unknown = {}, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function pathOf(input: RequestInfo | URL) {
  return new URL(String(input), window.location.origin).pathname;
}

function refreshCalls() {
  return fetchMock.mock.calls.filter(([input]) =>
    pathOf(input).endsWith('/auth/refresh'),
  );
}

function deferredResponse() {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  useSupportSessionStore.getState().clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('automatic cookie session refresh', () => {
  it('sends the required JSON object before retrying an expired read once', async () => {
    let reads = 0;
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init: RequestInit) => {
      if (pathOf(input).endsWith('/auth/refresh')) {
        // The API requires a JSON body before it can read the refresh cookie.
        const validBody = new Headers(init.headers).get('Content-Type') === 'application/json'
          && init.body === '{}';
        return response({}, validBody ? 200 : 422);
      }
      reads += 1;
      return reads === 1
        ? response({ detail: 'Missing authentication token' }, 401)
        : response({ items: ['customer'] });
    });

    await expect(apiRequest('/superadmin/customers')).resolves.toEqual({
      items: ['customer'],
    });
    expect(reads).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(refreshCalls()).toHaveLength(1);
    const refresh = refreshCalls()[0][1] as RequestInit;
    expect(refresh).toMatchObject({
      method: 'POST',
      credentials: 'include',
      body: '{}',
    });
    expect(new Headers(refresh.headers).get('Content-Type')).toBe('application/json');
    expect(new Headers(refresh.headers).get('X-Request-Id')).toEqual(expect.any(String));
  });

  it('coalesces overlapping expired reads into one refresh request', async () => {
    const refresh = deferredResponse();
    const reads = new Map<string, number>();
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const path = pathOf(input);
      if (path.endsWith('/auth/refresh')) return refresh.promise;
      const count = (reads.get(path) || 0) + 1;
      reads.set(path, count);
      return count === 1 ? response({}, 401) : response({ path });
    });

    const pending = Promise.all([
      apiRequest('/superadmin/customers'),
      apiRequest('/superadmin/commercial/overview'),
    ]);
    await vi.waitFor(() => {
      expect(reads.size).toBe(2);
      expect(refreshCalls()).toHaveLength(1);
    });
    refresh.resolve(response());

    await expect(pending).resolves.toEqual([
      { path: '/api/v1/superadmin/customers' },
      { path: '/api/v1/superadmin/commercial/overview' },
    ]);
    expect([...reads.values()]).toEqual([2, 2]);
    expect(refreshCalls()).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it.each(['GET', 'POST'])('does not replay a %s when refresh is rejected', async (method) => {
    fetchMock.mockImplementation(async () => response({}, 401));

    await expect(apiRequest('/projects', {
      method,
      ...(method === 'POST' ? { body: JSON.stringify({ name: 'Pending project' }) } : {}),
    })).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(refreshCalls()).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([input]) => pathOf(input).endsWith('/projects'))).toHaveLength(1);
  });

  it('stops after one refresh even if the retried read is still unauthorized', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) =>
      response({}, pathOf(input).endsWith('/auth/refresh') ? 200 : 401),
    );

    await expect(apiRequest('/superadmin/customers')).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(refreshCalls()).toHaveLength(1);
  });

  it('keeps caller cancellation separate while another read shares the refresh', async () => {
    const refresh = deferredResponse();
    const delivered = new Map<string, number>();
    const caller = new AbortController();
    const reason = new DOMException('Caller cancelled the request', 'AbortError');
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init: RequestInit) => {
      // Fetch rejects an already-aborted signal without dispatching HTTP.
      if (init.signal?.aborted) throw init.signal.reason;
      const path = pathOf(input);
      if (path.endsWith('/auth/refresh')) return refresh.promise;
      const count = (delivered.get(path) || 0) + 1;
      delivered.set(path, count);
      return count === 1 ? response({}, 401) : response({ path });
    });

    const cancelled = apiRequest('/superadmin/customers', {
      signal: caller.signal,
    }).catch((error: unknown) => error);
    const active = apiRequest('/superadmin/commercial/overview');
    await vi.waitFor(() => {
      expect(delivered.size).toBe(2);
      expect(refreshCalls()).toHaveLength(1);
    });
    caller.abort(reason);
    refresh.resolve(response());

    expect(await cancelled).toBe(reason);
    await expect(active).resolves.toEqual({
      path: '/api/v1/superadmin/commercial/overview',
    });
    expect(delivered.get('/api/v1/superadmin/customers')).toBe(1);
    expect(delivered.get('/api/v1/superadmin/commercial/overview')).toBe(2);
    expect(refreshCalls()).toHaveLength(1);
  });

  it('does not recursively refresh an authentication endpoint', async () => {
    fetchMock.mockResolvedValue(response({}, 401));

    await expect(apiRequest('/auth/me')).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refreshCalls()).toHaveLength(0);
  });

  it('stops without replay when the refresh transport fails', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (pathOf(input).endsWith('/auth/refresh')) {
        throw new TypeError('Network unavailable');
      }
      return response({}, 401);
    });

    await expect(apiRequest('/superadmin/customers')).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(refreshCalls()).toHaveLength(1);
  });
});
