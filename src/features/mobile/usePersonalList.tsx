import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import client, { ApiError } from '@/api/client';
import { useAuthStore } from '@/app/store/auth-store';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import { Button } from '@/components/ui/Button';
import { t } from '@/i18n';
import './personalList.css';

const snapshot = z.object({
  version: z.number().int().nonnegative(),
  settings: z.record(z.string(), z.unknown()),
});
const layout = z.object({
  columns: z.array(z.string()).optional(),
  zoom: z.union([z.literal(90), z.literal(100), z.literal(110)]).catch(100),
  filters: z.object({q: z.string().max(200).optional(), status: z.string().optional(), view: z.string().optional()}).optional(),
  lastProjectId: z.string().optional(),
});
const screens = {
  projects: {views: ['table','cards'], statuses: ['concept','in_controle','niet_conform','conform']},
  inspections: {views: ['todo','defects','reinspection','all'], statuses: ['uninspected','in_control','not_conform','conform','not_applicable']},
};
const listKeys = ['q', 'status', 'view', 'page', 'assembly'];

export function usePersonalList(screen: keyof typeof screens, labels: Record<string,string>, projectId?: string) {
  const account = useAuthStore(s => s.user);
  const impersonating = useAuthStore(s => s.impersonation?.active);
  const support = useSupportSessionStore(s => Boolean(s.session));
  const enabled = Boolean(account?.tenantId && account.email && !impersonating && !support &&
    !['platformadmin','superadmin'].includes(String(account.role).toLowerCase().replace(/[_-]/g,'')));
  const key = ['personal-list', account?.tenantId, account?.email, screen];
  const scope = JSON.stringify(key);
  const endpoint = '/preferences?screen=' + screen + '&expectedTenant=' + encodeURIComponent(String(account?.tenantId));
  const cache = useQueryClient();
  const [route, setRoute] = useSearchParams();
  const [draft, setDraft] = useState<{scope:string; columns:string[]; zoom:number}>();
  const query = useQuery({
    queryKey: key, enabled, staleTime: Infinity, gcTime: 0, retry: false,
    queryFn: async ({signal}) => snapshot.parse(await client.get(endpoint, {signal, cache:'no-store'})),
  });
  const parsed = layout.safeParse(enabled ? query.data?.settings : {});
  const saved = parsed.success ? parsed.data : undefined;
  const local = enabled && draft?.scope === scope ? draft : undefined;
  const zoom = local?.zoom ?? saved?.zoom ?? 100;
  const columns = local?.columns ?? saved?.columns ?? Object.keys(labels);
  const shown = (id: string) => columns.includes(id);
  const policy = screens[screen];
  const params = new URLSearchParams(route);
  const filters = saved?.filters;
  // A direct link always takes precedence. Never transfer a weld search to a different project.
  if (filters && !listKeys.some(k => params.has(k))) {
    if (filters.view && policy.views.includes(filters.view)) params.set('view', filters.view);
    if (filters.status && policy.statuses.includes(filters.status)) params.set('status', filters.status);
    if (filters.q && (!projectId || projectId === saved.lastProjectId)) params.set('q', filters.q);
  }
  const mutation = useMutation({
    retry: false,
    mutationFn: async (reset: boolean) => {
      if (!query.data || !enabled) throw new Error('No personal settings');
      const settings = { ...query.data.settings };
      for (const k of ['columns','filters','zoom','lastProjectId']) delete settings[k];
      const q = params.get('q') || '';
      const status = params.get('status') || '';
      const view = params.get('view') || '';
      if (!reset) Object.assign(settings, {
        columns: columns.filter(id => Object.keys(labels).includes(id)), zoom,
        filters: {
          ...(q && q.length <= 200 ? {q} : {}),
          ...(policy.views.includes(view) ? {view} : {}),
          ...(policy.statuses.includes(status) ? {status} : {}),
        },
        ...(projectId ? {lastProjectId:projectId} : {}),
      });
      const result = await client.put(endpoint, {version:query.data.version, settings});
      return {data:snapshot.parse(result), scope, reset};
    },
    onSuccess: result => {
      if (result.scope !== scope || !enabled) return;
      cache.setQueryData(key, result.data);
      setDraft(undefined);
      if (result.reset) {
        const next = new URLSearchParams(route);
        for (const k of ['q','view','page','status']) next.delete(k);
        setRoute(next, {replace:true});
      }
    },
  });
  const busy = mutation.isPending || query.isFetching;
  const conflict = mutation.error instanceof ApiError && mutation.error.status === 409;
  const reload = async () => {
    const fresh = await query.refetch();
    if (fresh.isSuccess) {
      setDraft(undefined);
      mutation.reset();
      const next = new URLSearchParams(route);
      for (const k of ['q','view','page','status']) next.delete(k);
      setRoute(next, {replace:true});
    }
  };
  const controls = enabled ? <details className="wi-personal-list">
    <summary>{t("Mijn weergave")}</summary>
    <div className="wi-actions">
      {Object.entries(labels).map(([id,label]) => <label key={id}>
        <input type="checkbox" checked={shown(id)} disabled={busy} onChange={() => {
          mutation.reset();
          setDraft({scope, zoom, columns:shown(id) ? columns.filter(x => x !== id) : [...columns,id]});
        }} /> {label}
      </label>)}
      <label>{t("Tekstgrootte")} <select value={zoom} disabled={busy}
        onChange={event => {mutation.reset(); setDraft({scope,columns,zoom:Number(event.target.value)});}}>
        {[90,100,110].map(size => <option key={size} value={size}>{size}%</option>)}
      </select></label>
    </div>
    <div className="wi-actions">
      <Button disabled={!query.data || conflict || busy || (params.get('q')?.length || 0) > 200} onClick={() => mutation.mutate(false)}>{t("Weergave en filters bewaren")}</Button>
      <Button disabled={!query.data || conflict || busy} variant="secondary" onClick={() => mutation.mutate(true)}>{t("Standaard herstellen")}</Button>
      <Button disabled={busy} variant="secondary" onClick={() => void reload()}>{t("Opnieuw laden")}</Button>
    </div>
    {(query.isError || mutation.isError) && <p role="alert">{conflict
      ? t("De weergave is elders gewijzigd. Laad de instellingen opnieuw.")
      : t("Instellingen niet beschikbaar. Probeer opnieuw.")}</p>}
    {mutation.data?.scope === scope && <p role="status">{t("Weergave opgeslagen.")}</p>}
  </details> : null;
  return {params, controls, shown, style: {zoom:zoom/100}, hasFilters: Boolean(filters)};
}
