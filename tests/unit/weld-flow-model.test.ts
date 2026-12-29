import { describe, expect, it } from 'vitest';
import type { Weld } from '@/types/domain';
import { initialWorklistParams, worklistView, nextWeldDestination, weldsForWorklist, worklistPath, worklistSearch } from '@/features/welds/weldWorklistModel';
import { uploadedAttachmentIds } from '@/features/welds/criterionEvidence';
import { isPublicDemoPath } from '@/lib/entryMode';
const weld = (id: string, result = 'uninspected', assembly = 'a'): Weld => ({ id, weld_no: id, project_id: 'p', assembly_id: assembly, inspection_status: result });

describe('scoped inspection work queue', () => {
  it('shows defects, reinspection or completed welds when the default queue would be empty', () => {
    const params = new URLSearchParams('assembly=a');
    const pending = weld('pending');
    const defect = weld('defect', 'not_conform');
    const repair = weld('repair', 'in_control');
    const done = weld('done', 'conform');
    for (const [rows, expected] of [
      [[defect, repair, done, pending], 'todo'],
      [[defect, repair, done], 'defects'],
      [[repair, done], 'reinspection'],
      [[done], 'all'],
    ] as const) {
      const active = initialWorklistParams([...rows], params);
      expect(worklistView(active)).toBe(expected);
      expect(weldsForWorklist([...rows], active)).toHaveLength(1);
      expect(active.get('assembly')).toBe('a');
    }
    expect(params.toString()).toBe('assembly=a');
  });
  it('honours explicit filters and restricts automatic selection to the current scope', () => {
    const welds = [weld('other', 'uninspected', 'b'), weld('repair', 'in_control')];
    for (const query of ['assembly=a', 'q=repair']) {
      const params = new URLSearchParams(query);
      expect(worklistView(initialWorklistParams(weldsForWorklist(welds, params, false), params))).toBe('reinspection');
    }
    for (const query of ['view=todo', 'view=defects', 'view=all', 'status=not_conform']) {
      const params = new URLSearchParams(query);
      expect(initialWorklistParams([welds[1]], params).toString()).toBe(query);
    }
  });
  it('uses the entire collection, preserves assembly/search context and chooses beyond page 1', () => {
    const rows = Array.from({ length: 22 }, (_, i) => weld(`W${i}`, i === 21 ? 'uninspected' : 'conform'));
    const params = new URLSearchParams('assembly=a&page=2&q=W&view=todo');
    const next = new URL(nextWeldDestination('p', 'W20', rows, params), 'https://test.invalid');
    expect(next.pathname).toBe('/projecten/p/lassen/W21/inspectie');
    expect(worklistSearch(next.searchParams.get('list')).toString()).toBe('q=W&view=todo&assembly=a&page=2');
    expect(weldsForWorklist(rows, params)).toHaveLength(1);
  });
  it('returns outstanding deviations to repair instead of treating assessed as released', () => {
    const next = nextWeldDestination('p', 'w1', [weld('w1', 'not_conform'), weld('w2', 'conform')], new URLSearchParams('view=todo'));
    expect(next).toBe('/projecten/p/lassen?view=defects');
  });
  it('reveals work outside the current filter and does not send an incomplete project to report', () => {
    expect(nextWeldDestination('p', 'w1', [weld('w1', 'conform'), weld('w2', 'uninspected', 'b')], new URLSearchParams('assembly=a&q=w1'))).toBe('/projecten/p/lassen?view=todo');
  });
  it('opens report only with a nonempty complete conforming list', () => {
    expect(nextWeldDestination('p', 'w1', [weld('w1', 'conform'), weld('w2', 'not_applicable')], new URLSearchParams())).toBe('/projecten/p/ce-v2');
    expect(nextWeldDestination('p', 'w1', [], new URLSearchParams())).not.toContain('ce-v2');
  });
  it('rejects return URL injection and preserves only work-list parameters', () => {
    expect(worklistPath('p', 'return=https://evil.invalid&view=all&redirect=/billing')).toBe('/projecten/p/lassen?view=all');
  });
});
it('extracts confirmed attachment identities from actual nested upload responses', () => {
  expect(uploadedAttachmentIds([[{ id: 'a', project_id: 'p' }], [{ attachment_id: 'b' }], [{ id: 'a' }]])).toEqual(['a', 'b']);
  expect(uploadedAttachmentIds({ items: [{ id: 'c' }] })).toEqual(['c']);
  expect(uploadedAttachmentIds({ ok: true, filename: 'photo.jpg' })).toEqual([]);
});
it('bounds the public demo entry without changing ordinary authentication routes', () => {
  expect(['/demo', '/demo/', '/demo/lassen/123'].map(isPublicDemoPath)).toEqual([true, true, true]);
  expect(['/demo-admin', '/projecten?demo=true', '/login', '/superadmin', '/DEMO', '/demonstration'].some(isPublicDemoPath)).toBe(false);
});

it('keeps canonical null inspection evidence uninspected despite a legacy conforming row flag', () => {
  const rows: Weld[] = [{ id: 'legacy', assembly_id: 'a', inspection_status: null, status: 'conform' }];
  expect(weldsForWorklist(rows, new URLSearchParams('view=todo'))).toHaveLength(1);
  expect(nextWeldDestination('p', 'legacy', rows, new URLSearchParams('view=todo'))).toBe('/projecten/p/lassen?view=todo');
  expect(nextWeldDestination('p', 'other', rows, new URLSearchParams('view=all'))).toContain('/legacy/inspectie');
});
it('continues the selected defects queue before revealing unrelated uninspected welds', () => {
  const rows = [weld('other-uninspected'), weld('current', 'conform'), weld('next-defect', 'not_conform')];
  const next = new URL(nextWeldDestination('p', 'current', rows, new URLSearchParams('view=defects&assembly=a')), 'https://test.invalid');
  expect(next.pathname).toBe('/projecten/p/lassen/next-defect/inspectie');
  expect(next.searchParams.get('view')).toBe('repair');
  expect(worklistSearch(next.searchParams.get('list')).get('view')).toBe('defects');
});
it('returns to an explicit work list when a selected queue has no further tasks', () => {
  expect(nextWeldDestination('p', 'current', [weld('current', 'conform'), weld('other-uninspected')], new URLSearchParams('view=defects&assembly=a'))).toBe('/projecten/p/lassen?view=todo&assembly=a');
  const next = new URL(nextWeldDestination('p', 'current', [weld('current', 'conform'), weld('uninspected'), weld('next-reinspection', 'in_control')], new URLSearchParams('view=reinspection')), 'https://test.invalid');
  expect(next.pathname).toBe('/projecten/p/lassen/next-reinspection/inspectie');
  expect(next.searchParams.has('view')).toBe(false);
  expect(worklistSearch(next.searchParams.get('list')).get('view')).toBe('reinspection');
});
it('accepts a weld number without dashes and respects the assembly filter', () => {
  const rows = [weld('LAS-001'), weld('LAS-001B', 'uninspected', 'b'), weld('LAS-002')];
  for (const q of ['las001', 'Las 001', 'LAS-001']) {
    expect(weldsForWorklist(rows, new URLSearchParams({ q, assembly: 'a', view: 'all' }))).toEqual([rows[0]]);
  }
});
