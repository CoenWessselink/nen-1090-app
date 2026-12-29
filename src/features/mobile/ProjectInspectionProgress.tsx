import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { t, useLanguage } from '@/i18n';
import type { Weld } from '@/types/domain';
import { weldNumber } from './mobile-utils';
import type { projectFlowSummary } from './projectFlowModel';
import { InspectionStatus } from './WorkflowUI';
import './inspection-progress.css';

type Summary = ReturnType<typeof projectFlowSummary>;
type QueueRow = Summary['rows'][number];
type Props = {
  base: string;
  summary: Summary;
  mayInspect: boolean;
  reportStatus: string;
};

function category(row: QueueRow) {
  switch (row.outcome) {
    case 'not_conform': return 'defects';
    case 'conform': return 'conform';
    case 'not_applicable': return 'excluded';
    default: return 'pending';
  }
}

type Category = ReturnType<typeof category>;
const batch = 6;

export function ProjectInspectionProgress({base, summary, mayInspect, reportStatus}: Props) {
  useLanguage();
  const [selected, setSelected] = useState<Category | 'all' | 'actions'>('actions');
  const [limit, setLimit] = useState(batch);
  const groups = [
    { key: 'conform', label: t('Conforme lassen'), count: summary.conform },
    { key: 'defects', label: t('Afwijkingen'), count: summary.rejected },
    { key: 'pending', label: t('Nog te beoordelen'), count: summary.uninspected + summary.inControl },
    { key: 'excluded', label: t('N.v.t.'), count: summary.notApplicable },
  ] as const;
  const rows = selected === 'all' ? summary.rows : selected === 'actions'
    ? summary.actions
    : summary.rows.filter(row => category(row) === selected);
  const choose = (next: typeof selected) => { setSelected(next); setLimit(batch); };
  const total = summary.total;
  return <section className="wi-inspection-summary" aria-labelledby="wi-progress-title">
    <div className="wi-progress-header">
      <h2 id="wi-progress-title">{t('Lasvoortgang')}</h2>
      <Link to={base + '/ce-v2'}>{t('Rapportstatus')} · {reportStatus}</Link>
    </div>
    <div className="wi-progress-total">
      <strong>{t('{done} van {total} lassen beoordeeld', {done: summary.assessed, total})}</strong>
      <span>{t('Gebaseerd op opgeslagen controlepunten')}</span>
    </div>
    <div className="wi-progress-track" aria-hidden="true">
      {groups.filter(group => group.count > 0).map(group => (
        <span key={group.key} data-state={group.key} style={{flexGrow: group.count}} />
      ))}
    </div>
    <div className="wi-progress-groups" role="group" aria-label={t('Lassen filteren')}>
      {groups.filter(group => group.key !== 'excluded' || group.count > 0).map(group => (
        <button key={group.key} type="button" data-state={group.key}
          aria-label={group.label + ' ' + group.count} aria-pressed={selected === group.key}
          onClick={() => choose(selected === group.key ? 'actions' : group.key)}>
          <span>{group.label}</span>
          <strong>{group.count}</strong>
        </button>
      ))}
    </div>
    <div className="wi-progress-controls">
      <button type="button" aria-pressed={selected === 'actions'} onClick={() => choose('actions')}>
        {t('Open lasacties')} ({summary.open})
      </button>
      <button type="button" aria-pressed={selected === 'all'} onClick={() => choose('all')}>
        {t('Alle lassen')} ({total})
      </button>
      <Link to={base + '/lassen?view=all'}>{t('Volledige werklijst openen')}<ArrowRight size={15} aria-hidden="true" /></Link>
    </div>
    {selected === 'pending' && <p className="wi-progress-note">
      {t('Niet gecontroleerd')} · {summary.uninspected} &nbsp; {t('In controle / herinspectie')} · {summary.inControl}
    </p>}
    {rows.length ? <ul className="wi-progress-rows" aria-label={t('Lassen')}>
      {rows.slice(0, limit).map(({weld, outcome}, index) => {
        const path = weld.id == null || weld.id === '' ? base + '/lassen?view=all' :
          base + '/lassen/' + encodeURIComponent(String(weld.id)) + '/inspectie' +
          (outcome === 'not_conform' ? '?view=repair' : '');
        const hint = String(weld.location || weld.assembly_name || weld.assembly_code || '');
        const action = !mayInspect || outcome === 'conform' || outcome === 'not_applicable'
          ? t('Inspectie bekijken') : outcome === 'not_conform' ? t('Herstel bekijken') : t('Inspectie openen');
        return <li key={String(weld.id ?? index)}>
          <Link to={path}>
            <span><strong>{weldNumber(weld as Weld)}</strong>{hint && <small>{hint}</small>}</span>
            <InspectionStatus value={outcome} />
            <span>{action}<ArrowRight size={15} aria-hidden="true" /></span>
          </Link>
        </li>;
      })}
    </ul> : <p className="wi-progress-note" role="status">{selected === 'actions'
      ? t('De geladen lassen zijn beoordeeld. Controleer het dossier voor de volgende stap.')
      : t('Geen resultaten gevonden.')}</p>}
    {rows.length > limit && <Button variant="secondary" onClick={() => setLimit(n => n + batch)}>
      {t('Meer tonen ({count} resterend)', {count: rows.length - limit})}
    </Button>}
  </section>;
}
