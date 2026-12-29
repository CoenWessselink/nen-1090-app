import type { PropsWithChildren } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/app/store/auth-store';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import { getWorkspaceKey, useWorkspaceKey } from '@/app/session/workspace';

// Only authentication bootstrap is outside this focused provider/cache test.
vi.mock('@/app/session/SessionContext', () => ({
  SessionProvider: ({ children }: PropsWithChildren) => children,
  useSession: () => ({ isAuthenticated: true, hasPermission: () => false }),
}));
import { AppProviders } from '@/app/providers/AppProviders';

const overviewKey = ['projects', 'overview', '', '', 1];
const user = { email: 'cache-a@example.com', tenant: 'Tenant A', tenantId: 'tenant-a' };
const support = {
  id: 'support-a', tenant_id: 'tenant-a', tenant_name: 'Tenant A',
  mode: 'read_only' as const, expires_at: '2099-01-01T00:00:00Z',
};

afterEach(() => {
  cleanup();
  useAuthStore.getState().clearSession();
});

it.each(['tenant', 'user', 'support session'])(
  'replaces the overview cache and discards late private data after changing %s',
  async (change) => {
    useAuthStore.getState().setSession(null, user);
    if (change === 'support session') useSupportSessionStore.getState().start(support);
    const originalWorkspace = getWorkspaceKey();
    const clients = new Map<string, QueryClient>();
    let delayed = false;
    let oldSignal: AbortSignal | undefined;
    let resolveOld!: (value: { name: string }) => void;
    const lateResponse = new Promise<{ name: string }>((resolve) => { resolveOld = resolve; });
    function Overview() {
      const workspace = useWorkspaceKey();
      clients.set(workspace, useQueryClient());
      const query = useQuery({
        queryKey: overviewKey,
        queryFn: ({ signal }) => {
          if (workspace === originalWorkspace && delayed) {
            oldSignal = signal;
            // Deliberately ignore cancellation, simulating a late old transport response.
            return lateResponse;
          }
          return Promise.resolve({ name: workspace === originalWorkspace ? 'Private project A' : 'Private project B' });
        },
      });
      return <div data-testid="overview">{query.data?.name || 'Loading'}</div>;
    }
    render(<AppProviders><Overview /></AppProviders>);
    await screen.findByText('Private project A');
    const oldClient = clients.get(originalWorkspace)!;
    delayed = true;
    let refresh: Promise<void>;
    act(() => { refresh = oldClient.refetchQueries({ queryKey: overviewKey }); });
    await waitFor(() => expect(oldSignal).toBeDefined());
    act(() => {
      if (change === 'tenant') useAuthStore.getState().setSession(null, { ...user, tenantId: 'tenant-b' });
      else if (change === 'user') useAuthStore.getState().setSession(null, { ...user, email: 'cache-b@example.com' });
      else useSupportSessionStore.getState().start({ ...support, id: 'support-b' });
    });
    expect(screen.getByTestId('overview')).not.toHaveTextContent('Private project A');
    await screen.findByText('Private project B');
    const currentClient = clients.get(getWorkspaceKey())!;
    expect(currentClient).not.toBe(oldClient);
    expect(oldSignal?.aborted).toBe(true);
    expect(oldClient.getQueryCache().getAll()).toHaveLength(0);
    await act(async () => {
      resolveOld({ name: 'Late private project A' });
      await refresh!;
      await lateResponse;
    });
    expect(screen.getByTestId('overview')).toHaveTextContent('Private project B');
    expect(currentClient.getQueryData(overviewKey)).toEqual({ name: 'Private project B' });
    expect(oldClient.getQueryCache().getAll()).toHaveLength(0);
  },
);
