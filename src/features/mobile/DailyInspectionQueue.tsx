import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight } from 'lucide-react';
import type { WorkItem, WorkQueue } from '@/api/workflow';
import { Button } from '@/components/ui/Button';
import { getLocale } from '@/i18n/language';
import { t, useLanguage } from '@/i18n';
import { dailyQueue, type WorkGroup } from './dailyQueue';
import { dateTime, InspectionStatus } from './WorkflowUI';
import './inspection-progress.css';

function QueueStatus({ item }: {item: WorkItem}) {
  if (item.weld_id) return <InspectionStatus value={item.status} />;
  return <span>{item.status === 'released' ? t('Vrijgegeven') : item.status === 'draft' ? t('Concept') : t('Actie nodig')}</span>;
}

function Details({ item }: {item: WorkItem}) {
  if (!item.weld_id || !item.total_checks || item.completed_checks == null) return null;
  return <small>{t('{value0} van {value1} controles beoordeeld', {
    value0: item.completed_checks, value1: item.total_checks,
  })}</small>;
}

type Props = { queue: WorkQueue; mayInspect: boolean; readOnly: boolean };
const batch = 10;
const groups: WorkGroup[] = ['repair', 'reinspect', 'resume', 'inspect', 'other'];

export function DailyInspectionQueue({ queue, mayInspect, readOnly }: Props) {
  const language = useLanguage();
  const [project, setProject] = useState('');
  const [filter, setFilter] = useState<WorkGroup | ''>('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(batch);
  const items = useMemo(() => dailyQueue(queue.items, mayInspect, readOnly, language), [queue.items, mayInspect, readOnly, language]);
  const projects = new Map(items.map(row => [row.item.project_id, row.project]));
  const projectId = projects.has(project) ? project : '';
  const terms = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const scope = items.filter(row => {
    if (projectId && row.item.project_id !== projectId) return false;
    const label = [row.item.title, row.project].join(' ').toLocaleLowerCase();
    return terms.every(term => label.includes(term));
  });
  const counts = groups.map(group => ({group, count: scope.filter(row => row.group === group).length}));
  const labels = {
    repair: t('Afwijkingen'), reinspect: t('Herinspectie'), resume: t('In uitvoering'),
    inspect: t('Te controleren'), other: t('Overige taken'),
  };
  const rows = filter ? scope.filter(row => row.group === filter) : scope;
  const visible = rows.slice(0, limit);
  const first = visible[0];
  const truncated = queue.has_more || (queue.total ?? 0) > queue.items.length;
  return <section className="wi-day" aria-labelledby="wi-day-title">
    <div className="wi-progress-header">
      <h2 id="wi-day-title">{t('Vandaag aandacht nodig')}</h2>
      <span>{new Date().toLocaleDateString(getLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</span>
    </div>
    {first?.item.weld_id && <div className="wi-day-start">
      <div>
        <span>{t('Aanbevolen volgende las')}</span>
        <strong>{first.item.title} · {first.project}</strong>
        <div><QueueStatus item={first.item} /> <Details item={first.item} /></div>
      </div>
      <Link to={first.to} className="btn btn-primary">{first.action}<ArrowRight size={17} aria-hidden="true" /></Link>
    </div>}
    <p className="wi-progress-note">{t('Werkvoorstel zonder vaste inspectiedata. Afwijkingen en herinspecties krijgen voorrang.')}</p>
    {truncated && <p className="wi-day-warning">
      {t('De {count} laatst gewijzigde taken zijn geladen. Open een project voor alle lassen.', {count: queue.items.length})}{' '}
      <Link to="/projecten">{t('Projecten openen')}</Link>
    </p>}
    <div className="wi-day-tools">
      <label className="wi-field">{t('Zoek op lasnummer of project')}
        <input type="search" className="input" value={search} onChange={event => {
          setSearch(event.target.value); setLimit(batch);
        }} />
      </label>
      <label className="wi-field">{t('Project')}
        <select value={projectId} onChange={event => {
          setProject(event.target.value); setFilter(''); setLimit(batch);
        }}>
          <option value="">{t('Alle projecten')}</option>
          {[...projects].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) =>
            <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="wi-field">{t('Volgende stap')}
        <select value={filter} onChange={event => {
          setFilter(event.target.value as WorkGroup | ''); setLimit(batch);
        }}>
          <option value="">{t('Alle taken')} ({scope.length})</option>
          {counts.map(({group, count}) => <option key={group} disabled={!count} value={group}>{labels[group]} ({count})</option>)}
        </select>
      </label>
    </div>
    {!visible.length ? <p role="status">{t('Geen open taken gevonden.')}</p> :
      <div className="wi-work-queue">
        <div className="wi-table-wrap wi-work-queue-table">
          <table className="wi-table">
            <thead><tr><th>{t('Project / las')}</th><th>{t('Volgende stap')}</th><th>{t('Status')}</th></tr></thead>
            <tbody>{visible.map(({ item, to, action, project: title, projectPath, identity }) => (
              <tr key={identity}>
                <td><Link to={to}>{item.title}</Link><small><Link to={projectPath}>{title}</Link></small></td>
                <td><Link to={to}>{action}</Link><Details item={item} /></td>
                <td><QueueStatus item={item} />
                  {item.updated_at && <small>{t('Bijgewerkt op {date}', {date: dateTime(item.updated_at)})}</small>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <ul className="wi-work-task-list" role="list" aria-label={t('Taken die aandacht nodig hebben')}>
          {visible.map(({item, to, action, project: title, projectPath, identity}) => (
            <li key={identity} className="wi-work-task">
              <div className="wi-work-task-title">
                <Link to={to}>{item.title}</Link>
                <p className="wi-work-task-project"><Link to={projectPath}>{title}</Link></p>
              </div>
              <div className="wi-work-task-status"><span className="wi-work-task-label">{t('Status')}</span>
                <QueueStatus item={item} /><Details item={item} />
              </div>
              {item.updated_at && <small>{t('Bijgewerkt op {date}', {date: dateTime(item.updated_at)})}</small>}
              <Link className="wi-work-task-action" to={to}><span>{action}</span>
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
        {rows.length > limit && <Button variant="secondary" onClick={() => setLimit(n => n + batch)}>
          {t('Meer tonen ({count} resterend)', { count: rows.length - limit })}
        </Button>}
      </div>}
  </section>;
}
