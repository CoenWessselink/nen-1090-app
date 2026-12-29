import { FieldProvider } from '@/features/welds/offline/FieldMode';
import { t, useLanguage } from '@/i18n';
import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { PropsWithChildren, useEffect, useLayoutEffect, useMemo } from 'react';
import { SessionProvider } from '@/app/session/SessionContext';
import { useWorkspaceKey } from '@/app/session/workspace';
import { ProjectProvider } from '@/context/ProjectContext';
import { notifyApiError } from '@/lib/apiErrorHandler';
import { ApiError } from '@/api/client';
import { useUiStore } from '@/app/store/ui-store';
function WorkspaceProviders({ children }: PropsWithChildren) {
  useLanguage();
  const workspace = useWorkspaceKey();
  const queryClient = useMemo(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (error) => notifyApiError(t("Gegevens laden mislukt"), error),
        }),
        defaultOptions: {
          queries: {
            meta: { workspace },
            retry: (count, error) =>
              !(
                error instanceof ApiError &&
                error.status >= 400 &&
                error.status < 500
              ) && count < 2,
            retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
            refetchOnWindowFocus: false,
            refetchOnReconnect: true,
            networkMode: 'online',
            staleTime: 60_000,
            gcTime: 5 * 60_000,
          },
          mutations: {
            networkMode: 'online',
            onError: (error) => notifyApiError(t("Actie mislukt"), error),
          },
        },
        // Each workspace owns its cache; a late response from another customer is never rendered here.
      }),
    [workspace],
  );
  useEffect(
    () => () => {
      void queryClient.cancelQueries();
      queryClient.clear();
    },
    [queryClient],
  );
  useLayoutEffect(() => {
    useUiStore.setState({
      globalSearch: '',
      notifications: [],
      toasts: [],
      notificationCenterOpen: false,
      commandPaletteOpen: false,
    });
  }, [workspace]);
  return (
    <QueryClientProvider client={queryClient}>
      <ProjectProvider key={workspace}>
        <FieldProvider>{children}</FieldProvider>
      </ProjectProvider>
    </QueryClientProvider>
  );
}
export function AppProviders({ children }: PropsWithChildren) {
  return (
    <SessionProvider>
      <WorkspaceProviders>{children}</WorkspaceProviders>
    </SessionProvider>
  );
}
