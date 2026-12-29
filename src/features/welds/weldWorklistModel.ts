import type { Weld } from '@/types/domain';
import { weldOutcome } from '@/features/mobile/workflowModel';

export type WeldWorkView = 'todo' | 'defects' | 'reinspection' | 'all';
const views = new Set<WeldWorkView>(['todo', 'defects', 'reinspection', 'all']);
const listKeys = ['q', 'status', 'view', 'assembly', 'page'] as const;

/** Carry only work-list filters, never a caller-controlled return URL. */
export function worklistSearch(value: string | URLSearchParams | null): URLSearchParams {
  const source = value instanceof URLSearchParams ? value : new URLSearchParams(value || '');
  const result = new URLSearchParams();
  for (const key of listKeys) {
    const item = source.get(key);
    if (item) result.set(key, item);
  }
  return result;
}
export function worklistPath(projectId: string, value?: string | URLSearchParams | null): string {
  const query = worklistSearch(value ?? null).toString();
  return `/projecten/${encodeURIComponent(projectId)}/lassen${query ? `?${query}` : ''}`;
}
export function worklistView(params: URLSearchParams): WeldWorkView {
  const value = params.get('view') as WeldWorkView;
  if (views.has(value)) return value;
  const legacy = params.get('status');
  return legacy === 'not_conform' ? 'defects' : legacy === 'in_control' ? 'reinspection' : legacy && legacy !== 'uninspected' ? 'all' : 'todo';
}
// Only infer the opening tab. A user-selected view, legacy status or saved
// preference stays explicit, even when it contains no welds. Derive the tab
// from the selected assembly and search results without changing the URL.
export function initialWorklistParams(scope: Weld[], params: URLSearchParams): URLSearchParams {
  if (params.has('view') || params.has('status') || !scope.length) return params;
  const outcomes = new Set(scope.map(weldOutcome));
  if (outcomes.has('uninspected')) return params;
  const result = new URLSearchParams(params);
  result.set('view', outcomes.has('not_conform') ? 'defects' : outcomes.has('in_control') ? 'reinspection' : 'all');
  return result;
}
// Ignore printed separators only for weld identifiers. Keep the saved spelling and all other filters intact.
function weldSearchKey(value: unknown): string {
  return String(value ?? '').toLowerCase().replace(/[\s\-‐‑–—]+/g, '');
}
export function weldsForWorklist(welds: Weld[], params: URLSearchParams, includeView = true): Weld[] {
  const search = (params.get('q') || '').trim().toLocaleLowerCase();
  const number = weldSearchKey(search);
  const assembly = params.get('assembly');
  const view = worklistView(params);
  const status = params.get('status');
  return welds.filter(weld => {
    if (assembly && String(weld.assembly_id) !== assembly) return false;
    if (search && !(number && [weld.weld_number, weld.weld_no].some(id => weldSearchKey(id).includes(number)))
      && ![weld.weld_number, weld.weld_no, weld.location, weld.wps, weld.wps_code, weld.welder_name, weld.welders, weld.assembly_name, weld.assembly_code]
      .some(value => String(value || '').toLocaleLowerCase().includes(search))) return false;
    if (!includeView) return true;
    const outcome = weldOutcome(weld);
    if (status && !params.has('view')) return outcome === status;
    return view === 'all' || outcome === (view === 'todo' ? 'uninspected' : view === 'defects' ? 'not_conform' : 'in_control');
  });
}
export function weldInspectionPath(projectId: string, weldId: string, params?: URLSearchParams, repair = false): string {
  const search = new URLSearchParams();
  const list = worklistSearch(params || null).toString();
  if (list) search.set('list', list);
  if (repair) search.set('view', 'repair');
  return `/projecten/${encodeURIComponent(projectId)}/lassen/${encodeURIComponent(weldId)}/inspectie${search.size ? `?${search}` : ''}`;
}

/** Called only after the inspection save was confirmed and the full list refreshed. */
export function nextWeldDestination(projectId: string, currentId: string, welds: Weld[], list: URLSearchParams): string {
  const scope = weldsForWorklist(welds, list, false);
  const selectedWork = weldsForWorklist(welds, list);
  const next = selectedWork.find(weld => String(weld.id) !== currentId && !['conform', 'not_applicable'].includes(weldOutcome(weld)));
  if (next) return weldInspectionPath(projectId, String(next.id), list, weldOutcome(next) === 'not_conform');
  const remaining = welds.filter(weld => !['conform', 'not_applicable'].includes(weldOutcome(weld)));
  if (!remaining.length && welds.length) return `/projecten/${encodeURIComponent(projectId)}/ce-v2`;
  // Keep the user's scope when it contains work; reveal work outside that scope otherwise.
  const pending = scope.filter(weld => !['conform', 'not_applicable'].includes(weldOutcome(weld)));
  const target = new URLSearchParams(pending.length ? list : undefined);
  target.delete('status');
  target.delete('page');
  const work = pending.length ? pending : remaining;
  target.set('view', work.some(weld => weldOutcome(weld) === 'uninspected') ? 'todo'
    : work.some(weld => weldOutcome(weld) === 'not_conform') ? 'defects' : 'reinspection');
  return worklistPath(projectId, target);
}
