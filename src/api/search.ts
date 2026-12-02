import client from '@/api/client';
import type { GlobalSearchResponse } from '@/types/domain';
export function searchGlobal(query: string) {
  return client.get<GlobalSearchResponse>(
    `/search?q=${encodeURIComponent(query.trim())}`,
  );
}
