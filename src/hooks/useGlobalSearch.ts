import { useQuery } from '@tanstack/react-query';
import { useWorkspaceKey } from '@/app/session/workspace';
import { searchGlobal } from '@/api/search';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';

export function useGlobalSearch(query: string) {
  const workspace = useWorkspaceKey();
  const supporting = useSupportSessionStore((state) => Boolean(state.session));
  const debounced = useDebouncedValue(query, 250);
  return useQuery({
    queryKey: ['global-search', workspace, debounced],
    queryFn: () => searchGlobal(debounced),
    enabled: !supporting && debounced.trim().length >= 2,
    staleTime: 30_000,
  });
}
