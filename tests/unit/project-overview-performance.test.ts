import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { parseProjectListSummary, getProjects } from '@/api/projects';
import { invalidateProjectWorkflow } from '@/features/mobile/workflowCache';
import { invalidateProjectCeCompliance } from '@/utils/queryInvalidation';

const summary = {
  inspections: { total: 250, assessed: 210, rejected: 12 },
  dossier: { status: 'released', review_is_current: true, blockers_count: 0, revision: 'actual-evidence-revision' },
};

describe('project overview summary contract', () => {
  it('accepts exact full-project counts and the current release identity', () => {
    expect(parseProjectListSummary(summary)).toEqual(summary);
  });
  it.each([
    undefined, null, {}, { inspections: {} },
    { ...summary, inspections: { total: 20, assessed: 21, rejected: 1 } },
    { ...summary, inspections: { total: 20, assessed: 1, rejected: 2 } },
    { ...summary, inspections: { total: 20, assessed: -1, rejected: 0 } },
    { ...summary, inspections: { total: '20', assessed: 1, rejected: 0 } },
    { ...summary, dossier: { ...summary.dossier, review_is_current: false } },
    { ...summary, dossier: { ...summary.dossier, status: 'unknown' } },
    { ...summary, dossier: { ...summary.dossier, blockers_count: -1 } },
    { ...summary, dossier: { ...summary.dossier, revision: '' } },
  ])('does not turn absent, invalid or stale release evidence into a valid summary: %j', (input) => {
    expect(parseProjectListSummary(input)).toBeUndefined();
  });
  it('retains a stale changes-requested state instead of claiming approval', () => {
    const changed = { ...summary, dossier: { ...summary.dossier, status: 'changes_requested', review_is_current: false, blockers_count: 3 } };
    expect(parseProjectListSummary(changed)).toEqual(changed);
  });
  it('passes list cancellation through to fetch without converting it into a server error', async () => {
    const abort = new AbortController();
    const fetch = vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    }));
    vi.stubGlobal('fetch', fetch);
    const request = getProjects({ search: 'old', include_summary: true }, abort.signal);
    const rejected = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    abort.abort();
    await rejected;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe('summary freshness', () => {
  it.each(['workflow', 'legacy-ce'])('invalidates cached project summaries after %s evidence changes', async (path) => {
    const cache = new QueryClient();
    const key = ['projects', 'overview', '', '', 1];
    cache.setQueryData(key, { items: [{ id: 'p-1', summary }] });
    cache.setQueryData(['customers'], { items: [] });
    if (path === 'workflow') await invalidateProjectWorkflow(cache, 'p-1');
    else invalidateProjectCeCompliance(cache, 'p-1');
    expect(cache.getQueryState(key)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(['customers'])?.isInvalidated).toBe(false);
    cache.clear();
  });
});
