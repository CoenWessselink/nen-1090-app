import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest } from '@/api/client';
import { State } from '@/features/superadmin/customers/customer-ui';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';

const fetchMock = vi.fn();

function waitForAbort() {
  fetchMock.mockImplementation((_input: RequestInfo | URL, init: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init.signal!;
      const abort = () => reject(signal.reason);
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort, { once: true });
    }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  useSupportSessionStore.getState().clear();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('API request deadlines', () => {
  it('shows a Dutch timeout in the customer state with an explicit retry', async () => {
    waitForAbort();
    const outcome = apiRequest('/superadmin/commercial/overview').catch(
      (error: unknown) => error,
    );

    await vi.advanceTimersByTimeAsync(11_999);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const error = await outcome;

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 0,
      details: { code: 'REQUEST_TIMEOUT' },
      requestId: expect.any(String),
    });
    const retry = vi.fn();
    render(<State error={error} onRetry={retry} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'De server reageert niet op tijd. Probeer het over een moment opnieuw.',
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent(/aborted|signal/i);
    expect(retry).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Opnieuw proberen' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('preserves a caller cancellation and clears the deadline', async () => {
    waitForAbort();
    const caller = new AbortController();
    const reason = new DOMException('Caller cancelled the request', 'AbortError');
    const outcome = apiRequest('/superadmin/customers', {
      signal: caller.signal,
    }).catch((error: unknown) => error);

    caller.abort(reason);
    expect(await outcome).toBe(reason);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('preserves an already-aborted caller signal and custom reason', async () => {
    waitForAbort();
    const caller = new AbortController();
    const reason = new Error('Workspace changed');
    caller.abort(reason);

    await expect(
      apiRequest('/superadmin/customers', { signal: caller.signal }),
    ).rejects.toBe(reason);
    expect(vi.getTimerCount()).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('submits a timed-out mutation once and does not claim it was not saved', async () => {
    waitForAbort();
    const outcome = apiRequest('/projects', {
      method: 'POST',
      body: JSON.stringify({ name: 'Timeout test' }),
    }).catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(12_000);
    expect(await outcome).toMatchObject({
      message: 'De server reageert niet op tijd. Controleer eerst of je wijziging is opgeslagen.',
      status: 0,
      details: { code: 'REQUEST_TIMEOUT' },
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify({ name: 'Timeout test' }),
    });
  });

  it('keeps a permission rejection distinct from a timeout', async () => {
    fetchMock.mockResolvedValue(new Response('{}', {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    }));

    await expect(apiRequest('/superadmin/customers')).rejects.toMatchObject({
      status: 403,
      message: 'Je hebt geen toegang tot deze handeling.',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not relabel an unrelated network error as a timeout', async () => {
    const reason = new TypeError('Network unavailable');
    fetchMock.mockRejectedValue(reason);

    await expect(apiRequest('/superadmin/customers')).rejects.toBe(reason);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
