import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, downloadUrlAsBlob } from '@/api/client';
import { env } from '@/lib/env';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';

const fetchMock = vi.fn();
const originalBackend = env.apiBaseUrl;
const pdfPath = '/billing/invoices/a1111111-1111-4111-8111-111111111111/pdf';
const body = '%PDF-1.7\nprotected invoice bytes\n%%EOF';
const pathOf = (input: RequestInfo | URL) => new URL(String(input), window.location.origin).pathname;
const refreshCalls = () => fetchMock.mock.calls.filter(([input, init]) => pathOf(input).endsWith('/auth/refresh') && init.method === 'POST');
const pdf = () => new Response(body, { headers: {
  'Content-Type': 'application/pdf',
  'Content-Disposition': `inline; filename="invoice.pdf"; filename*=UTF-8''Factuur%20%C3%89%C3%A9n.pdf`,
} });
const denied = () => new Response('{}', { status: 401, headers: { 'X-Request-Id': 'denied-request' } });
function deferred() {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>(complete => { resolve = complete; });
  return { promise, resolve };
}

beforeEach(() => {
  fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock);
  useSupportSessionStore.getState().clear(); env.apiBaseUrl = originalBackend;
});
afterEach(() => {
  useSupportSessionStore.getState().clear(); env.apiBaseUrl = originalBackend;
  vi.unstubAllGlobals(); vi.useRealTimers();
});

describe('protected download cookie refresh', () => {
  it('refreshes expired access once and returns the exact PDF and response filename', async () => {
    let downloads = 0;
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (pathOf(input).endsWith('/auth/refresh')) return new Response('{}');
      return ++downloads === 1 ? denied() : pdf();
    });
    const caller = new AbortController();
    const result = await downloadUrlAsBlob(pdfPath, {
      method: 'GET', signal: caller.signal, timeoutMs: 45_000,
      headers: { 'X-Request-Id': 'invoice-download-request' },
    });
    expect(await result.blob.text()).toBe(body);
    expect(result.blob.type).toBe('application/pdf');
    expect(result.filename).toBe('Factuur Één.pdf');
    expect(downloads).toBe(2); expect(refreshCalls()).toHaveLength(1);
    const requests = fetchMock.mock.calls.filter(([input]) => !pathOf(input).endsWith('/auth/refresh'));
    for (const [, init] of requests) {
      expect(init).toMatchObject({ method: 'GET', credentials: 'include' });
      expect(new Headers(init.headers).get('X-Request-Id')).toBe('invoice-download-request');
      expect(init.signal.aborted).toBe(false);
      expect(init).not.toHaveProperty('timeoutMs');
    }
    expect(refreshCalls()[0][1]).toMatchObject({ method: 'POST', credentials: 'include', body: '{}' });
  });

  it.each(['rejected', 'transport'] as const)('does not replay or return PDF bytes after %s refresh', async outcome => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (pathOf(input).endsWith('/auth/refresh') && outcome === 'transport') throw new TypeError('Network unavailable');
      return denied();
    });
    await expect(downloadUrlAsBlob(pdfPath)).rejects.toMatchObject({ status: 401, requestId: 'denied-request' });
    expect(fetchMock).toHaveBeenCalledTimes(2); expect(refreshCalls()).toHaveLength(1);
  });

  it('never loops when the retried download is still unauthorized', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => pathOf(input).endsWith('/auth/refresh') ? new Response('{}') : denied());
    await expect(downloadUrlAsBlob(pdfPath)).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(3); expect(refreshCalls()).toHaveLength(1);
  });

  it('shares one refresh between concurrent downloads and an ordinary API read', async () => {
    const refresh = deferred(); const reads = new Map<string, number>();
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const path = pathOf(input);
      if (path.endsWith('/auth/refresh')) return refresh.promise;
      const count = (reads.get(path) || 0) + 1; reads.set(path, count);
      if (count === 1) return denied();
      return path.endsWith('/current') ? new Response('{"ok":true}', { headers: { 'Content-Type': 'application/json' } }) : pdf();
    });
    const results = Promise.allSettled([
      downloadUrlAsBlob(pdfPath), downloadUrlAsBlob('/projects/p/exports/compliance/pdf'), apiRequest('/billing/current'),
    ]);
    await vi.waitFor(() => expect(refreshCalls()).toHaveLength(1));
    refresh.resolve(new Response('{}'));
    const resolved = await results;
    expect(resolved.map(item => item.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled']);
    expect([...reads.values()]).toEqual([2, 2, 2]); expect(refreshCalls()).toHaveLength(1);
  });

  it('keeps cancellation local while another download completes the shared refresh', async () => {
    const refresh = deferred(); const reads = new Map<string, number>(); const caller = new AbortController();
    const reason = new DOMException('The viewer closed', 'AbortError');
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init: RequestInit) => {
      if (init.signal?.aborted) throw init.signal.reason;
      const path = pathOf(input);
      if (path.endsWith('/auth/refresh')) return refresh.promise;
      const count = (reads.get(path) || 0) + 1; reads.set(path, count);
      return count === 1 ? denied() : pdf();
    });
    const cancelled = downloadUrlAsBlob(pdfPath, { signal: caller.signal }).catch(error => error);
    const active = downloadUrlAsBlob('/projects/p/exports/compliance/pdf').catch(error => error);
    // In the fixed client both calls have joined the same refresh.
    await vi.waitFor(() => expect(reads.size).toBe(2));
    caller.abort(reason); refresh.resolve(new Response('{}'));
    expect(await cancelled).toBe(reason);
    expect(await active).toHaveProperty('filename', 'Factuur Één.pdf');
    expect(reads.get('/api/v1' + pdfPath)).toBe(1);
    expect(refreshCalls()).toHaveLength(1);
  });

  it.each(['/auth/me', '/api/v1/auth/refresh', 'https://files.example.invalid/private.pdf'])('never refreshes excluded target %s', async path => {
    fetchMock.mockResolvedValue(denied());
    await expect(downloadUrlAsBlob(path)).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1); expect(refreshCalls()).toHaveLength(0);
    if (path.startsWith('https://files.')) expect(fetchMock.mock.calls[0][1].credentials).toBe('omit');
  });

  it('refreshes an explicitly configured backend while omitting credentials for a foreign host', async () => {
    env.apiBaseUrl = 'https://backend.example.invalid/api/v1';
    let downloads = 0;
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (pathOf(input).endsWith('/auth/refresh')) return new Response('{}');
      return ++downloads === 1 ? denied() : pdf();
    });
    await expect(downloadUrlAsBlob('https://backend.example.invalid/api/v1/documents/d/download')).resolves.toHaveProperty('filename');
    expect(refreshCalls()).toHaveLength(1);
    expect(fetchMock.mock.calls.every(([, init]) => init.credentials === 'include')).toBe(true);
    fetchMock.mockReset().mockResolvedValue(pdf());
    await downloadUrlAsBlob('https://foreign.example.invalid/file.pdf');
    expect(fetchMock.mock.calls[0][1].credentials).toBe('omit'); expect(refreshCalls()).toHaveLength(0);
  });

  it('does not add automatic replay to POST exports or explicitly anonymous downloads', async () => {
    fetchMock.mockResolvedValue(denied());
    await expect(downloadUrlAsBlob('/projects/p/exports/zip', { method: 'POST' })).rejects.toMatchObject({ status: 401 });
    await expect(downloadUrlAsBlob(pdfPath, { credentials: 'omit' })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(2); expect(refreshCalls()).toHaveLength(0);
  });

  it('keeps support-session restrictions before dispatch and on the refreshed download', async () => {
    const support = { id: 'f1111111-1111-4111-8111-111111111111', tenant_id: 'a1111111-1111-4111-8111-111111111111', tenant_name: 'Testbedrijf', mode: 'read_only' as const, expires_at: '2099-01-01T00:00:00Z' };
    useSupportSessionStore.getState().start(support);
    fetchMock.mockResolvedValue(pdf());
    await expect(downloadUrlAsBlob('/projects/p/exports/zip', { method: 'POST' })).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).not.toHaveBeenCalled();
    let downloads = 0;
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (pathOf(input).endsWith('/auth/refresh')) return new Response('{}');
      return ++downloads === 1 ? denied() : pdf();
    });
    await downloadUrlAsBlob('/projects/p/exports/compliance/pdf');
    const requests = fetchMock.mock.calls.filter(([input]) => !pathOf(input).endsWith('/auth/refresh'));
    expect(requests).toHaveLength(2);
    expect(requests.every(([, init]) => new Headers(init.headers).get('X-Support-Session') === support.id)).toBe(true);
    expect(new Headers(refreshCalls()[0][1].headers).has('X-Support-Session')).toBe(false);
  });

  it('preserves the configured PDF timeout after the successful refresh', async () => {
    vi.useFakeTimers(); let downloads = 0;
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init: RequestInit) => {
      if (pathOf(input).endsWith('/auth/refresh')) return new Response('{}');
      if (++downloads === 1) return denied();
      return new Promise<Response>((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason), { once: true }));
    });
    const outcome = downloadUrlAsBlob(pdfPath, { timeoutMs: 45_000, headers: { 'X-Request-Id': 'pdf-timeout' } }).catch(error => error);
    await vi.advanceTimersByTimeAsync(44_999);
    const retry = fetchMock.mock.calls.filter(([input]) => !pathOf(input).endsWith('/auth/refresh'))[1];
    expect(retry).toBeDefined(); expect(retry[1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).toMatchObject({ status: 0, details: { code: 'REQUEST_TIMEOUT' }, requestId: 'pdf-timeout' });
    expect(refreshCalls()).toHaveLength(1); expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['expired', 'cleared'] as const)('never retries a document in a support session that became %s during refresh', async change => {
    const support = { id: 'f1111111-1111-4111-8111-111111111111', tenant_id: 'a1111111-1111-4111-8111-111111111111', tenant_name: 'Testbedrijf', mode: 'read_only' as const, expires_at: '2099-01-01T00:00:00Z' };
    useSupportSessionStore.getState().start(support);
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (pathOf(input).endsWith('/auth/refresh')) {
        if (change === 'expired') useSupportSessionStore.getState().start({ ...support, expires_at: '2000-01-01T00:00:00Z' });
        else useSupportSessionStore.getState().clear();
        return new Response('{}');
      }
      return denied();
    });
    await expect(downloadUrlAsBlob('/projects/p/exports/compliance/pdf')).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).toHaveBeenCalledTimes(2); expect(refreshCalls()).toHaveLength(1);
  });

  it('bounds a stalled shared refresh and preserves the original download rejection', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init: RequestInit) => {
      if (pathOf(input).endsWith('/auth/refresh')) {
        return new Promise<Response>((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason), { once: true }));
      }
      return denied();
    });
    const outcome = downloadUrlAsBlob(pdfPath).catch(error => error);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(await outcome).toMatchObject({ status: 401, requestId: 'denied-request' });
    expect(fetchMock).toHaveBeenCalledTimes(2); expect(vi.getTimerCount()).toBe(0);
  });
});
