import { describe, expect, it } from 'vitest';
import { currentWeldChoice, linkChanges, weldLinkPayload, type LinkChanges } from '@/features/welds/weldSelections';

const existing = {
  wps_id: 'wp1', wps: 'WPS-A', material_id: 'm1', material: 'M-A',
  welder_id: 'l1', welders: 'Lasser A',
};
const lists = {
  wps_id: [{ id: 'wp1', code: 'WPS-A' }, { id: 'wp2', code: 'WPS-B' }],
  material_id: [{ id: 'm1', code: 'M-A' }, { id: 'm2', code: 'M-B' }],
  welder_id: [{ id: 'l1', name: 'Lasser A' }, { id: 'l2', name: 'Lasser B' }],
};
const offline = { wps_id: [], material_id: [], welder_id: [] };
const keys = ['wps_id', 'material_id', 'welder_id'] as const;

describe('weld selection round trip', () => {
  it('omits all untouched references on edits, even if catalogs fail or change', () => {
    expect(weldLinkPayload(existing, {}, offline, true)).toEqual({});
    expect(weldLinkPayload(existing, {}, lists, true)).toEqual({});
    expect(currentWeldChoice('wps_id', existing, [])).toEqual({ id: 'wp1', text: 'WPS-A' });
  });

  it('resolves a unique saved text without choosing an arbitrary master record', () => {
    const legacy = { ...existing, wps_id: '', welder_id: '' };
    expect(currentWeldChoice('wps_id', legacy, lists.wps_id)).toEqual({ id: 'wp1', text: 'WPS-A' });
    const duplicates = [...lists.welder_id, { id: 'l3', name: 'Lasser A' }];
    expect(currentWeldChoice('welder_id', legacy, duplicates)).toEqual({ id: 'saved-text', text: 'Lasser A' });
    const original = currentWeldChoice('wps_id', legacy, []);
    expect(original).toEqual({ id: 'saved-text', text: 'WPS-A' });
    const clear = linkChanges({}, 'wps_id', '', original, []);
    expect(weldLinkPayload(legacy, clear, offline, true)).toEqual({ wps_id: null, wps: null });
    expect(weldLinkPayload(legacy, linkChanges(clear, 'wps_id', original.id, original, []), offline, true)).toEqual({});
  });

  it('clears IDs and textual labels together and keeps explicit replacements through a refetch', () => {
    let changes: LinkChanges = {};
    for (const key of keys) {
      changes = linkChanges(changes, key, '', currentWeldChoice(key, existing, lists[key]), lists[key]);
    }
    expect(weldLinkPayload(existing, changes, lists, true)).toEqual({
      wps_id: null, wps: null, material_id: null, material: null,
      welder_id: null, welder_name: null, welders: null,
    });
    for (const key of keys) {
      changes = linkChanges(changes, key, lists[key][1].id, currentWeldChoice(key, existing, lists[key]), lists[key]);
    }
    expect(weldLinkPayload(existing, changes, offline, true)).toEqual({
      wps_id: 'wp2', wps: 'WPS-B', material_id: 'm2', material: 'M-B',
      welder_id: 'l2', welder_name: 'Lasser B', welders: 'Lasser B',
    });
  });

  it('includes project defaults on creation and respects a cleared default', () => {
    const draft = { ...existing, wps: '', material: '', welders: '' };
    expect(weldLinkPayload(draft, {}, offline, false)).toEqual({
      wps_id: 'wp1', wps: null, material_id: 'm1', material: null,
      welder_id: 'l1', welder_name: null, welders: null,
    });
    const changes = linkChanges({}, 'material_id', '', currentWeldChoice('material_id', draft, lists.material_id), lists.material_id);
    expect(weldLinkPayload(draft, changes, lists, false)).toEqual({
      wps_id: 'wp1', wps: 'WPS-A', material_id: null, material: null,
      welder_id: 'l1', welder_name: 'Lasser A', welders: 'Lasser A',
    });
  });
});
