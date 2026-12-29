import { PrepareInspections } from '@/features/welds/offline/FieldMode';
import { t, useLanguage } from '@/i18n';
import { usePersonalList } from './usePersonalList';
import { useAccess } from '@/hooks/useAccess';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Plus } from 'lucide-react';
import { getProject, getProjectWelds } from '@/api/projects';
import { deleteWeld } from '@/api/welds';
import { ConfirmDialog } from '@/components/confirm-dialog/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { MobilePageScaffold } from './MobilePageScaffold';
import { InspectionStatus, Message, ProjectTabs, ResourceState, dateTime } from './WorkflowUI';
import { normalizeApiError, weldNumber } from './mobile-utils';
import { invalidateProjectWorkflow } from './workflowCache';
import { weldOutcome } from './workflowModel';
import { initialWorklistParams, weldInspectionPath, weldsForWorklist, worklistSearch, worklistView, type WeldWorkView } from '@/features/welds/weldWorklistModel';
import type { Weld } from '@/types/domain';
import '@/features/welds/weld-flow.css';

export function MobileWeldsPage() {
  useLanguage();
  const writable = useAccess('welds.write');
  const { projectId = '' } = useParams();
  const [, setParams] = useSearchParams();
  const personal = usePersonalList('inspections', {
    location: t('Locatie / assemblage'), wps: t('WPS / lasser'), date: t('Laatst geïnspecteerd'),
  }, projectId);
  const {params} = personal;
  const cache = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<Weld | null>(null);
  const [error, setError] = useState('');
  const project = useQuery({ queryKey: ['project', projectId], queryFn: () => getProject(projectId) });
  // Read the complete canonical collection. Filters and pagination never truncate the queue.
  const query = useQuery({ queryKey: ['project-welds', projectId], queryFn: () => getProjectWelds(projectId) });
  const all = query.data?.items || [];
  const search = params.get('q') || '';
  const assembly = params.get('assembly') || '';
  const scope = weldsForWorklist(all, params, false);
  const active = initialWorklistParams(scope, params);
  const view = worklistView(active);
  const rows = weldsForWorklist(scope, active);
  const pages = Math.max(1, Math.ceil(rows.length / 20));
  const page = Math.min(pages, Math.max(1, Number(params.get('page')) || 1));
  const visible = rows.slice((page - 1) * 20, page * 20);
  const next = rows.find(row => weldOutcome(row) === 'uninspected') || rows.find(row => ['not_conform', 'in_control'].includes(weldOutcome(row)));
  const list = worklistSearch(params);
  const newParams = new URLSearchParams();
  if (assembly) newParams.set('assembly', assembly);
  if (list.size) newParams.set('list', list.toString());
  const createPath = `/projecten/${projectId}/lassen/nieuw${newParams.size ? `?${newParams}` : ''}`;
  const views: Array<{ value: WeldWorkView; label: string; count: number }> = [
    { value: 'todo', label: t('Te controleren'), count: scope.filter(row => weldOutcome(row) === 'uninspected').length },
    { value: 'defects', label: t('Afwijkingen'), count: scope.filter(row => weldOutcome(row) === 'not_conform').length },
    { value: 'reinspection', label: t('Herinspectie'), count: scope.filter(row => weldOutcome(row) === 'in_control').length },
    { value: 'all', label: t('Alle lassen'), count: scope.length },
  ];
  function filter(key: string, value: string) {
    const nextParams = new URLSearchParams(params);
    if (value) nextParams.set(key, value); else nextParams.delete(key);
    nextParams.delete('page');
    if (personal.hasFilters && !nextParams.has('status') && !nextParams.has('view')) nextParams.set('view', view);
    if (key === 'view') nextParams.delete('status');
    setParams(nextParams, { replace: true });
  }
  function inspectPath(weld: Weld) {
    return weldInspectionPath(projectId, String(weld.id), list, ['not_conform', 'in_control'].includes(weldOutcome(weld)));
  }
  function actionLabel(weld: Weld) {
    if (!writable) return t('Inspectie bekijken');
    const outcome = weldOutcome(weld);
    return outcome === 'not_conform' ? t('Herstel vastleggen') : outcome === 'in_control' ? t('Herinspectie openen') : outcome === 'uninspected' ? t('Controleren') : t('Inspectie bekijken');
  }
  function maintenance(weld: Weld) {
    if (!writable) return null;
    return <details className="wi-row-menu"><summary aria-label={t('Meer acties voor las {number}', { number: weldNumber(weld) })}>{t('Meer')}</summary><div className="wi-row-menu-items">
      <Link to={`/projecten/${projectId}/lassen/${weld.id}/bewerken${list.size ? `?list=${encodeURIComponent(list.toString())}` : ''}`}>{t('Bewerken')}</Link>
      <Button variant="ghost" disabled={deleting} onClick={() => setSelected(weld)}>{t('Verwijderen')}</Button>
    </div></details>;
  }
  async function remove() {
    if (!writable || !selected || deleting) return;
    setDeleting(true);
    setError('');
    try {
      await deleteWeld(projectId, String(selected.id));
      setSelected(null);
      await invalidateProjectWorkflow(cache, projectId);
    } catch (e) { setError(normalizeApiError(e, t('Las verwijderen mislukt.'))); }
    finally { setDeleting(false); }
  }
  const allAssessed = all.length > 0 && all.every(row => ['conform', 'not_applicable'].includes(weldOutcome(row)));
  return <MobilePageScaffold title={t('Lassen controleren')} subtitle={String(project.data?.name || t('Lasregistratie en inspecties'))} backTo={`/projecten/${projectId}/overzicht`}
    rightSlot={writable ? <Link className="btn btn-secondary" to={createPath}><Plus size={16}/>{t('Nieuwe las')}</Link> : null}>
    <ProjectTabs projectId={projectId} active="lassen"/>
    {query.isSuccess && !writable ? <div className="wi-worklist-intro"><Message>{t("Je bekijkt deze inspectie alleen-lezen.")}</Message>{allAssessed ? <Link className="btn btn-secondary" to={`/projecten/${projectId}/ce-v2`}>{t("Verder naar rapportage")}</Link> : null}</div> : null}
    {query.isSuccess && writable ? <section className="wi-worklist-intro" aria-label={t('Volgende stap')}>
      <div><h2>{!all.length ? t('Voeg de eerste las toe') : next ? t('Ga verder waar je was gebleven') : allAssessed ? t('De lassen zijn beoordeeld') : t('Deze selectie is afgerond')}</h2>
        <p>{!all.length ? t('Leg de las vast. De uitgangspunten van dit project worden overgenomen.') : allAssessed ? t('Controleer nu de dossierpunten en het rapport. Beoordeling en vrijgave blijven afzonderlijke stappen.') : t('Werk de controlepunten per las af. Je resultaten en bewijs blijven bij de juiste las.')}</p></div>
      {!all.length && writable ? <Link className="btn btn-primary" to={createPath}>{t('Eerste las toevoegen')}<Plus size={16}/></Link>
        : next ? <Link className="btn btn-primary" to={inspectPath(next)}>{writable && weldOutcome(next) === 'uninspected' ? t('Volgende las controleren') : actionLabel(next)}<ArrowRight size={16}/></Link>
        : allAssessed ? <Link className="btn btn-primary" to={`/projecten/${projectId}/ce-v2`}>{t('Verder naar rapportage')}<ArrowRight size={16}/></Link>
        : <Button onClick={() => { const p = new URLSearchParams(); p.set('view', 'all'); setParams(p); }}>{t('Alle lassen bekijken')}</Button>}
    </section> : null}
    <div className="wi-worklist-views" role="group" aria-label={t('Werklijst kiezen')}>
      {views.map(item => <button key={item.value} type="button" aria-pressed={view === item.value} onClick={() => filter('view', item.value)}><span>{item.label}</span><strong>{query.isSuccess ? item.count : '—'}</strong></button>)}
    </div>
    <div className="wi-toolbar">
      <label className="wi-field">{t('Zoeken')}<Input type="search" value={search} placeholder={t('Lasnummer, locatie, WPS of lasser')} onChange={event => filter('q', event.target.value)}/></label>
      {assembly ? <Button variant="secondary" onClick={() => filter('assembly', '')}>{t('Alle assemblages')}</Button> : null}
      {params.get('status') && !params.has('view') ? <Button variant="secondary" onClick={() => filter('view', 'all')}>{t('Resultaatfilter wissen')}</Button> : null}
      {view === 'reinspection' ? <p className="wi-muted">{t('Lassen in controle of in afwachting van herinspectie. Leg herstel en herinspectie apart vast.')}</p> : null}
    </div>
    {writable && <PrepareInspections projectId={projectId} rows={visible}/>}
    {personal.controls}
    {error ? <Message tone="error">{error}</Message> : null}
    <ResourceState loading={query.isPending} error={query.error} onRetry={() => query.refetch()} empty={!rows.length ? (writable ? t('Geen lassen in deze selectie. Kies een andere werklijst of voeg een las toe.') : t('Geen lassen in deze selectie.')) : undefined}>
      <div className="wi-table-wrap wi-weld-table"><table style={personal.style} className="wi-table"><thead><tr><th>{t('Las')}</th>{personal.shown('location') && <th>{t('Locatie / assemblage')}</th>}{personal.shown('wps') && <th>{t('WPS / lasser')}</th>}<th>{t('Resultaat')}</th>{personal.shown('date') && <th>{t('Laatst geïnspecteerd')}</th>}<th>{t('Volgende actie')}</th></tr></thead><tbody>
        {visible.map(weld => <tr key={String(weld.id)}><td><Link to={inspectPath(weld)}>{weldNumber(weld)}</Link><small>{String(weld.execution_class || t('Klasse niet ingesteld'))}</small></td>
          {personal.shown('location') && <td>{String(weld.location || '—')}<small>{String(weld.assembly_name || weld.assembly_code || '')}</small></td>}
          {personal.shown('wps') && <td>{String(weld.wps || weld.wps_code || '—')}<small>{String(weld.welder_name || weld.welders || t('Geen lasser gekoppeld'))}</small></td>}
          <td><InspectionStatus value={weldOutcome(weld)}/></td>{personal.shown('date') && <td>{dateTime(weld.inspected_at)}</td>}
          <td><div className="wi-actions"><Link to={inspectPath(weld)}>{actionLabel(weld)}</Link>{maintenance(weld)}</div></td></tr>)}
      </tbody></table></div>
      <div style={personal.style} className="wi-weld-cards">{visible.map(weld => <article className="wi-weld-card" key={String(weld.id)}>
        <div className="wi-weld-card-head"><h3><Link to={inspectPath(weld)}>{weldNumber(weld)}</Link></h3><InspectionStatus value={weldOutcome(weld)}/></div>
        {personal.shown('location') && <p>{String(weld.location || weld.assembly_name || weld.assembly_code || '—')}</p>}
        {personal.shown('wps') && <dl><div><dt>WPS</dt><dd>{String(weld.wps || weld.wps_code || '—')}</dd></div><div><dt>{t('Lasser')}</dt><dd>{String(weld.welder_name || weld.welders || '—')}</dd></div></dl>}
        <div className="wi-actions"><Link className="btn btn-secondary" to={inspectPath(weld)}>{actionLabel(weld)}<ArrowRight size={15}/></Link>{maintenance(weld)}</div>
      </article>)}</div>
      <div className="wi-pagination"><span>{t('{count} lassen · pagina {page} van {pages}', { count: rows.length, page, pages })}</span><div className="wi-actions">
        <Button variant="secondary" disabled={page === 1} onClick={() => { const p = new URLSearchParams(params); p.set('page', String(page - 1)); setParams(p); }}>{t('Vorige')}</Button>
        <Button variant="secondary" disabled={page === pages} onClick={() => { const p = new URLSearchParams(params); p.set('page', String(page + 1)); setParams(p); }}>{t('Volgende')}</Button>
      </div></div>
    </ResourceState>
    <ConfirmDialog open={Boolean(selected)} title={t('Las verwijderen')} description={t('Las {value0} en gekoppelde inspecties en foto’s worden verwijderd. Dit kan niet ongedaan worden gemaakt.', { value0: selected ? weldNumber(selected) : '' })}
      confirmLabel={deleting ? t('Verwijderen…') : t('Las verwijderen')} danger onConfirm={remove} onClose={() => !deleting && setSelected(null)}/>
  </MobilePageScaffold>;
}
