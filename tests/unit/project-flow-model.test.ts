import { describe, expect, it } from 'vitest';
import type { DossierReview } from '@/api/workflow';
import { projectBasisPath, projectFlowSummary, projectNextAction, projectSetupStep } from '@/features/mobile/projectFlowModel';
const base = { projectId: 'p', project: { execution_class: 'EXC2', inspection_template_id: 'chosen' }, writable: true, canCreateWeld: true };
const inspection = (weld_id: string, result: string) => ({ weld_id, persisted: true, checks: [{ result, allow_na: true }] });

describe('project flow from stored evidence', () => {
  it('does not trust weld-row approval flags and keeps ambiguous or incomplete inspections open', () => {
    const welds = [{ id: 'a', status: 'conform' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }];
    const counts = projectFlowSummary(welds, [inspection('b', 'conform'), inspection('c', 'not_conform'), inspection('d', 'in_control'), inspection('e', 'conform'), inspection('e', 'not_conform')]);
    expect(counts).toMatchObject({ total: 5, conform: 1, rejected: 1, inControl: 1, uninspected: 2, open: 4 });
    expect(counts.conform + counts.rejected + counts.inControl + counts.uninspected + counts.notApplicable).toBe(counts.total);
    expect(projectNextAction({ ...base, welds, inspections: [] })?.to).toBe('/projecten/p/lassen/a/inspectie');
  });
  it('does not suggest a completed project while evidence is missing or loading', () => {
    expect(projectNextAction({ ...base, welds: undefined, inspections: undefined })).toBeNull();
    expect(projectNextAction({ ...base, welds: [], inspections: [] })?.to).toBe('/projecten/p/lassen/nieuw');
    expect(projectNextAction({ ...base, project: { execution_class: 'EXC2' }, welds: [], inspections: [] })?.to).toBe('/projecten/p/bewerken?step=uitgangspunten');
  });
  it('continues a weld with its own source template and keeps repair separate from inspection approval', () => {
    const welds = [{ id: 'w', template_id: 'own-template' }];
    expect(projectNextAction({ ...base, project: { execution_class: 'EXC2' }, welds, inspections: [] })?.to).toBe('/projecten/p/lassen/w/inspectie');
    expect(projectNextAction({ ...base, welds, inspections: [inspection('w', 'not_conform')] })?.to).toBe('/projecten/p/lassen/w/inspectie?view=repair');
    expect(projectNextAction({ ...base, welds, inspections: [inspection('w', 'in_control')] })?.title).toBe('Controle voortzetten');
  });
  it('opens reporting after assessment without claiming an unverified release', () => {
    const stale = { status: 'released', blockers: [], revision: 'new', source_hash: 'a'.repeat(64), release: { id: 'r', revision: 'old' } } as DossierReview;
    const next = projectNextAction({ ...base, welds: [{ id: 'w' }], inspections: [inspection('w', 'conform')], review: stale });
    expect(next).toMatchObject({ to: '/projecten/p/ce-v2', title: 'Rapportage afronden' });
  });
  it('never sends read-only support to a mutation route', () => {
    expect(projectNextAction({ ...base, project: {}, support: true, welds: undefined, inspections: undefined })?.to).toBe('/projecten/p/lassen');
    expect(projectBasisPath('p', false)).toBe('/projecten/p/overzicht#uitgangspunten');
    expect(projectNextAction({ ...base, canCreateWeld: false, welds: [], inspections: [] })?.to).toBe('/projecten/p/lassen');
  });
  it('supports direct setup links without interpreting arbitrary input as a later stage', () => {
    expect(projectSetupStep('uitgangspunten')).toBe(1);
    expect(projectSetupStep('2')).toBe(1);
    expect(projectSetupStep('basis')).toBe(1);
    expect(projectSetupStep('project')).toBe(0);
    expect(projectSetupStep('anything')).toBe(0);
  });
});
