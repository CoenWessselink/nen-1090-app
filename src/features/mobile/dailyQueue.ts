import type { WorkItem } from '@/api/workflow';
import { normalizeInspectionResult } from '@/features/welds/inspectionEvidence';
import { t } from '@/i18n';
import { workItemPath } from './workflowModel';

export type WorkGroup = 'repair' | 'reinspect' | 'resume' | 'inspect' | 'other';
const priority: Record<WorkGroup, number> = { repair: 0, reinspect: 1, resume: 2, inspect: 3, other: 4 };

export function workGroup(item: WorkItem): WorkGroup | null {
  if (!item.weld_id) return 'other';
  const outcome = normalizeInspectionResult(item.status);
  if (outcome === 'conform' || outcome === 'not_applicable') return null;
  if (outcome === 'not_conform') return 'repair';
  if (/^(gerepareerd|repaired)$/i.test(item.status) || /reinspect/i.test(item.kind)) return 'reinspect';
  if (outcome === 'in_control' || Number(item.completed_checks) > 0) return 'resume';
  return 'inspect';
}

function actionFor(item: WorkItem, group: WorkGroup, mayInspect: boolean, readOnly: boolean) {
  if (readOnly || (!mayInspect && item.weld_id)) return t('Bekijken');
  switch (group) {
    case 'repair': return t('Afwijking en herstel openen');
    case 'reinspect': return t('Herinspectie openen');
    case 'resume': return t('Controle voortzetten');
    case 'inspect': return t('Las controleren');
    case 'other': return /dossier|report|review/.test(item.kind) ? t('Rapportage openen') : t('Bekijken');
  }
}

// updated_at is a modification time, never an appointment or a deadline.
// Within each phase, pick the least recently updated weld first.
export function dailyQueue(items: WorkItem[], mayInspect: boolean, readOnly: boolean, language?: string) {
  const unique = new Set<string>();
  const entries = items.flatMap(item => {
    const group = workGroup(item);
    const identity = JSON.stringify([item.project_id, item.weld_id ? 'weld' : item.kind, item.weld_id || item.id]);
    if (!group || !item.project_id || unique.has(identity)) return [];
    unique.add(identity);
    const changed = Date.parse(item.updated_at || '');
    const project = [item.project_number, item.project_name].filter(Boolean).join(' · ') || item.project_id;
    const projectPath = '/projecten/' + encodeURIComponent(item.project_id) + '/overzicht';
    return [{
      item, identity, project, group, projectPath,
      updated: Number.isFinite(changed) ? changed : Number.MAX_SAFE_INTEGER,
      to: readOnly && !item.weld_id ? projectPath : workItemPath(item),
      action: actionFor(item, group, mayInspect, readOnly),
    }];
  });
  const compare = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
  return entries.sort((a, b) => priority[a.group] - priority[b.group] ||
    a.updated - b.updated || compare.compare(a.project, b.project) || compare.compare(a.item.title, b.item.title));
}
