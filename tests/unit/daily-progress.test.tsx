import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { setLanguage } from '@/i18n/language';
import type { WorkItem } from '@/api/workflow';
import { DailyInspectionQueue } from '@/features/mobile/DailyInspectionQueue';
import { dailyQueue } from '@/features/mobile/dailyQueue';
import { ProjectInspectionProgress } from '@/features/mobile/ProjectInspectionProgress';
import { projectFlowSummary } from '@/features/mobile/projectFlowModel';

function task(id: string, status = 'niet_gecontroleerd', extra: Partial<WorkItem> = {}): WorkItem {
  return { id, status, weld_id: id, project_id: 'p', project_name: 'Loods', title: 'L-' + id, kind: 'inspection', ...extra };
}
afterEach(() => {
  cleanup();
  act(() => setLanguage('nl', false));
});

describe('daily overview', () => {
  it('prioritises repairs, reinspections and partial inspections, deduplicates and ignores already accepted welds', () => {
    const rows = [task('a'), task('b', 'conform'), task('c', 'in_control'), task('d', 'defect'),
      task('e', 'gerepareerd'), task('f', 'niet_gecontroleerd', {completed_checks: 2}),
      task('g', 'not_applicable'), task('a'), task('h', 'draft', {weld_id: undefined, kind: 'dossier'})];
    const result = dailyQueue(rows, true, false);
    expect(result.map(r => r.item.id)).toEqual(['d','e','c','f','a','h']);
    expect(result[0].to).toBe('/projecten/p/lassen/d/inspectie?view=repair');
    expect(result[1].to).toBe('/projecten/p/lassen/e/inspectie?view=repair');
    expect(result[2].to).toBe('/projecten/p/lassen/c/inspectie');
    expect(result.at(-1)?.to).toBe('/projecten/p/ce-v2');
  });
  it('uses the oldest change within a group, never marks a modification date as an appointment', () => {
    const rows = [task('9'), task('10', 'defect', {updated_at:'2026-03-16'}),task('8', 'defect', {updated_at:'2026-02-14'})];
    expect(dailyQueue(rows, true, false).map(r => r.item.id)).toEqual(['8','10','9']);
  });
  it('offers viewing only for read-only support', () => {
    const result = dailyQueue([task('w'), task('d', 'draft', {weld_id: undefined,kind: 'dossier'})], true, true);
    expect(result.every(r => r.action === 'Bekijken')).toBe(true);
    expect(result[1].to).toBe('/projecten/p/overzicht');
  });
  it('limits visible tasks and correctly narrows the suggested weld on project and phase changes', () => {
    const items = [...Array.from({length: 499}, (_,i) => task(String(i))),
      task('x', 'defect', {project_id:'q', project_name:'Platform'})];
    const view = render(<MemoryRouter><DailyInspectionQueue queue={{items, counts:{}, has_more:true, total:501,last_saved_inspection:null}} mayInspect readOnly={false} /></MemoryRouter>);
    expect(view.container.querySelector('.wi-day-start')).toHaveTextContent('L-x');
    expect(screen.getByText('Projecten openen')).toHaveAttribute('href','/projecten');
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', {name:/Meer tonen/}));
    expect(screen.getAllByRole('listitem')).toHaveLength(20);
    const [project, phase] = screen.getAllByRole('combobox');
    fireEvent.change(phase,{target:{value:'repair'}});
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.change(project,{target:{value:'p'}});
    expect(view.container.querySelector('.wi-day-start')).toHaveTextContent('L-0');
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
    expect(phase).toHaveValue('');
  });
});

describe('project inspection progress', () => {
  it('holds a weld back when the overall result is pending, even with conforming controls', () => {
    const summary = projectFlowSummary([{id:'a'},{id:'b'},{id:'c'}],[
      {weld_id:'a',overall_status:'in_control',checks:[{status:'conform'}]},
      {weld_id:'b',overall_status:'niet_gecontroleerd',checks:[{status:'not_applicable',allow_na:true}]},
      {weld_id:'c',overall_status:'conform',checks:[{status:'defect'}]},
    ]);
    expect(summary).toMatchObject({total:3, conform:0, inControl:1, uninspected:1, rejected:1, open:3});
    expect(summary.actions.map(row => row.weld.id)).toEqual(['c','a','b']);
  });
  it('keeps deviations, accepted welds and pending work disjoint, with working filters and links', () => {
    const welds = ['a','b','c','d'].map(id => ({id, weld_no:'W-'+id}));
    const summary = projectFlowSummary(welds,[
      {weld_id:'a',checks:[{status:'conform'}]},
      {weld_id:'b',checks:[{status:'defect'}]},
      {weld_id:'c',checks:[{status:'in_control'}]},
    ]);
    render(<MemoryRouter><ProjectInspectionProgress summary={summary} base="/projecten/p" mayInspect reportStatus="Concept" /></MemoryRouter>);
    const controls = within(screen.getByRole('group'));
    expect(screen.getByText('2 van 4 lassen beoordeeld')).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(controls.getByRole('button',{name:/Afwijkingen 1/}));
    expect(screen.getByRole('link',{name:/W-b/})).toHaveAttribute('href','/projecten/p/lassen/b/inspectie?view=repair');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(controls.getByRole('button',{name:/Conforme lassen 1/}));
    expect(screen.getByRole('link',{name:/W-a/})).toHaveAttribute('href','/projecten/p/lassen/a/inspectie');
    fireEvent.click(controls.getByRole('button',{name:/Nog te beoordelen 2/}));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button',{name:/Alle lassen/}));
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });
});
