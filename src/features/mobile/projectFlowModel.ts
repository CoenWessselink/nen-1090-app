import { t } from '@/i18n';
import type { DossierReview } from '@/api/workflow';
import { isCurrentDossierRelease } from '@/features/ce-dossier/dossierReviewModel';
import { currentInspectionForWeld, inspectionOutcomeForWeld } from '@/features/ce-dossier/reportEvidence';

type Data = Record<string, unknown>;
export type ProjectFlowStep = 'overzicht' | 'uitgangspunten' | 'lassen' | 'ce-v2';
export type ProjectFlowArea = ProjectFlowStep | 'documenten' | 'historie' | 'onderdelen';

export function projectSetupStep(value: string | null): 0 | 1 {
  return ['uitgangspunten', 'basis', '2'].includes(value || '') ? 1 : 0;
}

export function projectBasisPath(projectId: string, writable = true): string {
  const base = `/projecten/${encodeURIComponent(projectId)}`;
  return writable ? `${base}/bewerken?step=uitgangspunten` : `${base}/overzicht#uitgangspunten`;
}

/** Counts come from current saved inspections, never from row status or defaults. */
export function projectFlowSummary(welds: Data[], inspections: Data[]) {
  const rows = welds.map(weld => ({ weld, outcome: inspectionOutcomeForWeld(weld, inspections) }));
  const conform = rows.filter(row => row.outcome === 'conform').length;
  const notApplicable = rows.filter(row => row.outcome === 'not_applicable').length;
  const rejected = rows.filter(row => row.outcome === 'not_conform').length;
  const uninspected = rows.filter(row => row.outcome === 'uninspected').length;
  const inControl = rows.filter(row => row.outcome === 'in_control').length;
  return { rows, total: rows.length, conform, notApplicable, rejected, uninspected, inControl,
    assessed: conform + notApplicable + rejected, open: rejected + uninspected + inControl };
}

export type ProjectNextAction = {
  step: ProjectFlowStep;
  to: string;
  title: string;
  detail: string;
};

/** Missing/loading evidence never becomes a completed project or a report approval. */
export function projectNextAction({ projectId, project, welds, inspections, review, writable, canCreateWeld, support = false, summary: suppliedSummary }: {
  projectId: string;
  project: Data;
  welds: Data[] | undefined;
  inspections: Data[] | undefined;
  review?: DossierReview;
  writable: boolean;
  canCreateWeld: boolean;
  support?: boolean;
  summary?: ReturnType<typeof projectFlowSummary>;
}): ProjectNextAction | null {
  const base = `/projecten/${encodeURIComponent(projectId)}`;
  if (support) return { step: 'lassen', to: `${base}/lassen`, title: t('Lassen en inspecties bekijken'), detail: t('Registraties binnen deze meekijksessie') };
  if (!writable && !canCreateWeld) return { step: 'lassen', to: `${base}/lassen`, title: t('Lassen en inspecties bekijken'), detail: t('Alleen lezen') };
  const executionClass = project.execution_class || project.executieklasse || project.exc_class;
  if (!executionClass) return { step: 'uitgangspunten', to: projectBasisPath(projectId, writable), title: t('Uitgangspunten aanvullen'), detail: t('Leg de uitvoeringsklasse en de controlebasis van dit project vast.') };
  if (!welds || !inspections) return null;
  const template = project.inspection_template_id || project.default_template_id || project.runtime_template_id;
  if (!welds.length) {
    if (!template) return { step: 'uitgangspunten', to: projectBasisPath(projectId, writable), title: t('Controlebasis aanvullen'), detail: t('Kies het inspectietemplate voordat je de eerste las controleert.') };
    return canCreateWeld
      ? { step: 'lassen', to: `${base}/lassen/nieuw`, title: t('Eerste las toevoegen'), detail: t('De vastgelegde projectwaarden staan klaar voor de nieuwe las.') }
      : { step: 'lassen', to: `${base}/lassen`, title: t('Lassen bekijken'), detail: t('Nog geen lassen geregistreerd in dit project.') };
  }
  const summary = suppliedSummary || projectFlowSummary(welds, inspections);
  const next = summary.rows.find(row => row.outcome === 'uninspected')
    || summary.rows.find(row => row.outcome === 'in_control')
    || summary.rows.find(row => row.outcome === 'not_conform');
  if (next) {
    const weldId = String(next.weld.id || '');
    if (!weldId) return { step: 'lassen', to: `${base}/lassen`, title: t('Open lassen bekijken'), detail: t('Controleer de actuele lasregistraties voordat je verdergaat.') };
    const inspection = currentInspectionForWeld(next.weld, inspections);
    const weldTemplate = next.weld.template_id || next.weld.inspection_template_id || next.weld.runtime_template_id || inspection?.template_id;
    if (!template && !weldTemplate && next.outcome === 'uninspected') return { step: 'uitgangspunten', to: projectBasisPath(projectId, writable), title: t('Controlebasis aanvullen'), detail: t('Koppel de controlebasis voor de nog niet beoordeelde lassen.') };
    const path = `${base}/lassen/${encodeURIComponent(weldId)}/inspectie`;
    const label = String(next.weld.weld_number || next.weld.weld_no || next.weld.code || weldId);
    return { step: 'lassen', to: next.outcome === 'not_conform' ? `${path}?view=repair` : path,
      title: next.outcome === 'not_conform' ? t('Afwijking en herstel openen') : next.outcome === 'in_control' ? t('Controle voortzetten') : t('Volgende las controleren'),
      detail: t('{value0} · {value1} open lasacties', { value0: label, value1: summary.open }) };
  }
  return { step: 'ce-v2', to: `${base}/ce-v2`, title: isCurrentDossierRelease(review) ? t('Rapport bekijken') : t('Rapportage afronden'),
    detail: isCurrentDossierRelease(review) ? t('Open het rapport van de vastgelegde vrijgave.') : t('Bekijk de onderbouwing, open punten en beoordeling in één scherm.') };
}
