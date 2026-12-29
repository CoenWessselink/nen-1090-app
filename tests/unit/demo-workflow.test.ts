import { describe, expect, it } from 'vitest';
import {
  DEMO_WELD_LIMIT, acceptBasis, changedBasis, reopenDemo, ACKNOWLEDGMENTS, CHECK_IDS, afterInspection, demoWorkList, answersComplete, blankAnswers, canReleaseDemo,
  canReviewDemo, changeDemoSource, createDemoState, demoGreenProposals, demoSourceReady, demoStorageKey,
  newDemoWeld, nextInspection, persistDemoState, readDemoState, releaseDemo, reviewDemo,
  sampleEvidence, validateDemoState, weldOutcome, type DemoAnswers, type DemoState,
} from '@/features/demo/demoModel';

const assessed = (): DemoAnswers => Object.fromEntries(CHECK_IDS.map(id => [id, { result: 'conform', note: '', evidence: [] }])) as DemoAnswers;
function ready(): DemoState {
  const state = createDemoState('inspectie');
  state.welds = state.welds.map(weld => ({ ...weld, answers: assessed() }));
  for (const key of ACKNOWLEDGMENTS) state.acknowledgments[key] = true;
  return state;
}
function storage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) || null, setItem: (key: string, value: string) => { values.set(key, value); } };
}
describe('public demo business journey', () => {
  it('only suggests unanswered points on an untouched first inspection, without changing its outcome', () => {
    const weld = newDemoWeld('L-001');
    const draft = structuredClone(weld.answers);
    expect(demoGreenProposals(weld, draft)).toEqual(CHECK_IDS);
    draft.surface.result = 'not_conform';
    draft.dimensions.result = 'not_applicable';
    expect(demoGreenProposals(weld, draft)).toEqual(['identification']);
    expect(weld.answers).toEqual(blankAnswers());
    expect(weldOutcome(weld)).toBe('uninspected');
    expect(demoGreenProposals({ ...weld, answers: draft }, draft)).toEqual([]);
    const repair = { description: 'Repair', at: '2026-01-01', evidence: [sampleEvidence()] };
    expect(demoGreenProposals({ ...weld, repair }, blankAnswers())).toEqual([]);
    expect(demoGreenProposals({ ...weld, reinspection: blankAnswers() }, blankAnswers())).toEqual([]);
    expect(demoGreenProposals({ ...weld, previousRounds: [{ repair, reinspection: assessed() }] }, blankAnswers())).toEqual([]);
    weld.answers.identification.note = 'Existing draft';
    expect(demoGreenProposals(weld, weld.answers)).toEqual([]);
  });
  it('uses the saved outcome to focus the task, even after several repair rounds', () => {
    const state = createDemoState('herstel');
    const weld = state.welds[2];
    expect(demoWorkList(state)).toMatchObject({
      filter: 'not_conform', next: { weld: { number: 'L-003' } }, counts: { not_conform: 1, conform: 3 },
    });
    weld.repair = { description: 'First repair', at: '2026-01-01', evidence: [sampleEvidence()] };
    weld.reinspection = blankAnswers();
    expect(demoWorkList(state).filter).toBe('reinspection');
    const failing = { ...weld, reinspection: structuredClone(weld.answers) };
    expect(afterInspection(state, failing).page).toBe('deviations');
    state.welds[2] = failing;
    expect(demoWorkList(state).filter).toBe('not_conform');
    const passing = { ...failing, reinspection: assessed() };
    expect(afterInspection(state, passing).page).toBe('report');
    state.welds[2] = passing;
    expect(demoWorkList(state)).toMatchObject({ filter: 'all', next: undefined, counts: { conform: 4 } });
    expect(demoWorkList(state).visible).toHaveLength(4);
    expect(passing.answers.surface.result).toBe('not_conform');
  });
  it('never promotes a hidden row and honours the next pending inspection before the report', () => {
    const state = createDemoState('inspectie');
    expect(demoWorkList(state).filter).toBe('uninspected');
    expect(demoWorkList(state, 'all', ' L-004 ').next?.weld.number).toBe('L-004');
    expect(demoWorkList(state, 'not_conform').next).toBeUndefined();
    expect(demoWorkList(state, 'all', 'L-001').next).toBeUndefined();
    expect(demoWorkList(state, undefined, 'NO MATCH').next).toBeUndefined();
    expect(afterInspection(state, { ...state.welds[2], answers: assessed() })).toEqual({ page: 'inspection', id: state.welds[3].id });
    expect(demoWorkList(createDemoState('project')).visible).toHaveLength(0);
  });
  it('keeps built-in weld links stable before the first save without writing storage', () => {
    const store = storage();
    const inspection = readDemoState('inspectie', store).state;
    const repair = readDemoState('herstel', store).state;
    for (const state of [inspection, repair]) {
      const reopened = readDemoState(state.scenario, store).state;
      expect(reopened.welds.map(weld => weld.id)).toEqual(state.welds.map(weld => weld.id));
      expect(store.getItem(demoStorageKey(state.scenario))).toBeNull();
    }
    expect(new Set([...inspection.welds, ...repair.welds].map(weld => weld.id)).size).toBe(8);
    expect(newDemoWeld('L-003').id).not.toBe(newDemoWeld('L-003').id);
  });
  it('preserves saved example UUIDs, added welds and evidence when reopening', () => {
    const store = storage();
    const state = createDemoState('herstel');
    // Existing releases generated random IDs for these built-in examples.
    state.welds = state.welds.map(weld => ({ ...weld, id: crypto.randomUUID() }));
    state.welds.push(newDemoWeld('L-005', 'Saved custom example'));
    persistDemoState(state, store);
    const serialized = store.getItem(demoStorageKey('herstel'));
    expect(readDemoState('herstel', store)).toEqual({ state, unavailable: false });
    expect(store.getItem(demoStorageKey('herstel'))).toBe(serialized);
  });
  it('encodes the non-ASCII sample illustration as valid UTF-8 image bytes', () => {
    const sample = sampleEvidence();
    const bytes = Uint8Array.from(atob(sample.data.split(',')[1]), value => value.charCodeAt(0));
    const svg = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    expect(svg).toContain('ILLUSTRATION · NO INSPECTION EVIDENCE');
    expect(svg).toContain('>DEMO</text>');
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
  });
  it('repairs only the old built-in image when reopening a saved demo, retaining all other evidence and history', () => {
    const state = releaseDemo(reviewDemo(ready()));
    const sample = sampleEvidence();
    const other = { ...sample, id: 'user-supplied-image', data: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg"><text>Custom example</text></svg>') };
    state.welds[0].answers.identification.evidence = [sample, other];
    const legacy = structuredClone(state);
    const svg = new TextDecoder().decode(Uint8Array.from(atob(sample.data.split(',')[1]), value => value.charCodeAt(0)));
    legacy.welds[0].answers.identification.evidence[0].data = 'data:image/svg+xml;base64,' + btoa(svg);
    const store = storage();
    store.setItem(demoStorageKey('inspectie'), JSON.stringify(legacy));
    expect(readDemoState('inspectie', store)).toEqual({ state, unavailable: false });
    expect(JSON.parse(store.getItem(demoStorageKey('inspectie'))!)).toEqual(legacy);
  });
  it('starts new projects and welds without guessed basis or conform results', () => {
    const state = createDemoState('project');
    const weld = newDemoWeld('L-001');
    expect(state.project.executionClass).toBe('');
    expect(state.project.template).toBe('');
    expect(state.welds).toEqual([]);
    expect(weldOutcome(weld)).toBe('uninspected');
    expect(answersComplete(weld.answers)).toBe(false);
    expect(demoSourceReady(state)).toBe(false);
  });
  it('retains a partial deviation as unfinished; evidence is required before advancing', () => {
    const weld = newDemoWeld('L-003');
    weld.answers = assessed();
    weld.answers.surface = { result: 'not_conform', note: 'Visible demo finding', evidence: [] };
    expect(answersComplete(weld.answers)).toBe(false);
    expect(weldOutcome(weld)).toBe('uninspected');
    weld.answers.surface.evidence = [sampleEvidence()];
    expect(answersComplete(weld.answers)).toBe(true);
    expect(weldOutcome(weld)).toBe('not_conform');
    weld.repair = { description: 'Demo repair', evidence: [sampleEvidence()], at: new Date().toISOString() };
    weld.reinspection = blankAnswers();
    expect(weldOutcome(weld)).toBe('reinspection');
    expect(weld.answers.surface.result).toBe('not_conform');
    weld.reinspection = assessed();
    expect(weldOutcome(weld)).toBe('conform');
    expect(weld.answers.surface.result).toBe('not_conform');
  });
  it('allows N/A only for the configured checkpoint and with a reason', () => {
    const answers = assessed();
    answers.identification.result = 'not_applicable';
    answers.identification.note = 'Incorrectly omitted identification';
    expect(answersComplete(answers)).toBe(false);
    answers.identification.result = 'conform';
    answers.dimensions.result = 'not_applicable';
    expect(answersComplete(answers)).toBe(false);
    answers.dimensions.note = 'Documented demo scope reason';
    expect(answersComplete(answers)).toBe(true);
  });
  it('selects only the next unfinished inspection, wraps, and stops when assessed', () => {
    const state = createDemoState('inspectie');
    const first = nextInspection(state)!;
    expect(first.number).toBe('L-003');
    expect(nextInspection(state, first.id)?.number).toBe('L-004');
    expect(nextInspection(state, state.welds[3].id)?.number).toBe('L-003');
    state.welds = state.welds.map(weld => ({ ...weld, answers: assessed() }));
    expect(nextInspection(state)).toBeUndefined();
  });
  it('requires every acknowledgement, then separate review before the release', () => {
    let state = ready();
    state.acknowledgments.evidence = false;
    expect(canReviewDemo(state)).toBe(false);
    expect(() => reviewDemo(state)).toThrow();
    state.acknowledgments.evidence = true;
    expect(canReviewDemo(state)).toBe(true);
    expect(canReleaseDemo(state)).toBe(false);
    expect(() => releaseDemo(state)).toThrow();
    state = reviewDemo(state);
    expect(canReleaseDemo(state)).toBe(true);
    expect(state.release).toBeNull();
    state = releaseDemo(state);
    expect(state.release?.revision).toBe(state.revision);
    expect(state.history.map(item => item.action)).toEqual(['review', 'release']);
  });
  it('invalidates release for a changed source, preserves history, and needs all checks again', () => {
    const released = releaseDemo(reviewDemo(ready()));
    const edited = changeDemoSource(released, { project: { ...released.project, drawing: 'DEMO-DRAWING rev. C' } }, 'basis');
    expect(edited.release).toEqual(released.release);
    expect(edited.review).toEqual(released.review);
    expect(edited.revision).toBe(released.revision + 1);
    expect(canReviewDemo(edited)).toBe(false);
    expect(canReleaseDemo(edited)).toBe(false);
    for (const key of ACKNOWLEDGMENTS) edited.acknowledgments[key] = true;
    expect(canReleaseDemo(edited)).toBe(false);
    expect(() => reviewDemo(edited)).toThrow();
    expect(changedBasis(edited.welds[0], edited.project)).toEqual(['drawing']);
    const acknowledged = edited.welds.reduce((value,weld) => acceptBasis(value,weld.id,true),edited);
    expect(acknowledged.welds[0].basis.drawing).toEqual(released.project.drawing);
    const rereleased = releaseDemo(reviewDemo(acknowledged));
    expect(rereleased.history.filter(item => item.action === 'release')).toHaveLength(2);
    expect(rereleased.release?.revision).toBe(edited.revision);
  });
  it('preserves the reviewed revision when source data is saved without changes', () => {
    const state = releaseDemo(reviewDemo(ready()));
    const unchanged = changeDemoSource(state, { project: { ...state.project }, welds: structuredClone(state.welds) }, 'basis');
    expect(unchanged).toBe(state);
    expect(canReleaseDemo(unchanged)).toBe(true);
    expect(unchanged.history).toHaveLength(2);
  });
  it('keeps state per scenario and resets only the chosen scenario', () => {
    const store = storage();
    const project = createDemoState('project'); project.project.name = 'Saved example';
    const inspection = createDemoState('inspectie'); inspection.welds[2].answers = assessed();
    persistDemoState(project, store); persistDemoState(inspection, store);
    expect(readDemoState('project', store).state.project.name).toBe('Saved example');
    expect(weldOutcome(readDemoState('inspectie', store).state.welds[2])).toBe('conform');
    persistDemoState(createDemoState('inspectie'), store);
    expect(weldOutcome(readDemoState('inspectie', store).state.welds[2])).toBe('uninspected');
    expect(readDemoState('project', store).state.project.name).toBe('Saved example');
  });
  it('rejects wrong scenarios, malformed storage and remote evidence URLs', () => {
    const state = createDemoState('herstel');
    expect(validateDemoState(state, 'project')).toBeNull();
    const store = storage();
    store.setItem(demoStorageKey('inspectie'), '{broken');
    expect(readDemoState('inspectie', store).unavailable).toBe(true);
    state.welds[2].answers.surface.evidence[0].data = 'https://example.test/customer.jpg';
    expect(validateDemoState(state, 'herstel')).toBeNull();
    expect(() => persistDemoState(state, store)).toThrow();
  });
  it('surfaces blocked local storage; it never reports a successful save', () => {
    const state = createDemoState('project');
    expect(() => persistDemoState(state, { setItem() { throw new DOMException('Quota exceeded', 'QuotaExceededError'); } })).toThrow();
    expect(readDemoState('project', { getItem() { throw new DOMException('Blocked', 'SecurityError'); } }).unavailable).toBe(true);
  });
});

describe('demo weld defaults', () => {
  it('migrates only missing snapshots without losing IDs, approvals, history or proof', () => {
    const saved = releaseDemo(reviewDemo(ready()));
    saved.welds[0].answers.surface.evidence.push(sampleEvidence());
    const store = storage();
    const legacy = JSON.stringify(saved, (key, value) => key === 'basis' ? undefined : value);
    store.setItem(demoStorageKey('inspectie'), legacy);
    const restored = readDemoState('inspectie', store);
    expect(restored).toEqual({ state: saved, unavailable: false });
    expect(store.getItem(demoStorageKey('inspectie'))).toBe(legacy);
    const next = changeDemoSource(restored.state, {
      project: { ...saved.project, drawing: 'Rev. C', wps: 'B', material: 'M-B', welder: 'Lasser B' },
    }, 'basis');
    next.welds.push(newDemoWeld('L-005', '', next.project));
    persistDemoState(next, store);
    const reopened = readDemoState('inspectie', store).state;
    expect(reopened.welds[0]).toEqual(saved.welds[0]);
    expect(reopened.welds[4].basis).toMatchObject({ drawing: 'Rev. C', wps: 'B', material: 'M-B', welder: 'Lasser B' });
    expect(canReleaseDemo(reopened)).toBe(false);
  });

  it('does not refill intentionally blank fields after changing defaults', () => {
    const state = createDemoState('inspectie');
    state.welds[0].basis.wps = '';
    state.project.wps = 'new default';
    expect(validateDemoState(state, 'inspectie')?.welds[0].basis.wps).toBe('');
  });
});

describe('demo review guards', () => {
  it('records why a reviewed or released dossier is reopened and invalidates all confirmations', () => {
    const released = releaseDemo(reviewDemo(ready()));
    expect(() => reopenDemo(released, ' ')).toThrow();
    const draft = reopenDemo(released, '  Updated checks  ');
    expect(draft.history.at(-1)).toMatchObject({action:'reopen',reason:'Updated checks',from:'release',revision:1});
    expect(draft.review).toBeNull();
    expect(draft.release).toBeNull();
    expect(canReviewDemo(draft)).toBe(false);
    expect(ACKNOWLEDGMENTS.every(key => !draft.acknowledgments[key])).toBe(true);
    expect(validateDemoState(draft, 'inspectie')).toEqual(draft);
  });

  it('requires explicit acceptance for every changed weld and invalidates acceptance after a change', () => {
    const start = ready();
    start.project.wps = 'new WPS';
    const partiallyAccepted = start.welds.slice(1).reduce((state,weld)=>acceptBasis(state,weld.id,true),start);
    expect(canReviewDemo(partiallyAccepted)).toBe(false);
    const accepted = acceptBasis(partiallyAccepted,start.welds[0].id,true);
    expect(canReviewDemo(accepted)).toBe(true);
    expect(canReviewDemo(acceptBasis(accepted,start.welds[0].id,false))).toBe(false);
    const modified = changeDemoSource(accepted,{project:{...accepted.project,drawing:'C'}},'basis');
    expect(modified.acceptedBasis).toEqual([]);
  });

  it('keeps weld numbers intact while ignoring spaces and hyphens when searching', () => {
    for (const search of ['L003', 'L 003', 'l-003', 'L–003', '003', 'kolomvoet']) {
      expect(demoWorkList(createDemoState('inspectie'),undefined,search).next?.weld.number).toBe('L-003');
    }
  });
  it('keeps the hundredth weld and blocks the next one', () => {
    const state = createDemoState('project');
    state.welds = Array.from({length:DEMO_WELD_LIMIT}, (_,i)=>newDemoWeld('W-'+i));
    expect(validateDemoState(state, 'project')?.welds).toHaveLength(100);
    state.welds.push(newDemoWeld('W-101'));
    expect(validateDemoState(state, 'project')).toBeNull();
  });
});
