import { z } from 'zod';

export const DEMO_WELD_LIMIT = 100;
export const DEMO_SCENARIOS = ['project', 'inspectie', 'herstel'] as const;
export type DemoScenario = (typeof DEMO_SCENARIOS)[number];
export const CHECK_IDS = ['identification', 'surface', 'dimensions'] as const;
export type DemoCheckId = (typeof CHECK_IDS)[number];
export const ACKNOWLEDGMENTS = ['scope', 'evidence', 'findings'] as const;
export type DemoAcknowledgment = (typeof ACKNOWLEDGMENTS)[number];
const resultSchema = z.enum(['', 'conform', 'not_conform', 'not_applicable']);
const evidenceSchema = z.object({ id: z.string(), name: z.string().max(200), data: z.string().max(1_500_000).regex(/^data:image\/(?:jpeg|png|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/) });
const answerSchema = z.object({ result: resultSchema, note: z.string().max(4000), evidence: z.array(evidenceSchema).max(3) });
const answersSchema = z.object({ identification: answerSchema, surface: answerSchema, dimensions: answerSchema });
const repairSchema = z.object({ description: z.string().max(4000), evidence: z.array(evidenceSchema).max(3), at: z.string() });
const basisSchema = z.object({
  executionClass: z.enum(['', 'EXC1', 'EXC2', 'EXC3', 'EXC4']),
  template: z.enum(['', 'demo-vt-1']), drawing: z.string().max(150), material: z.string().max(100),
  wps: z.string().max(100), welder: z.string().max(100),
});
const weldSchema = z.object({
  basis: basisSchema.optional(),
  id: z.string(), number: z.string().min(1).max(50), location: z.string().max(150),
  answers: answersSchema,
  repair: repairSchema.nullable(),
  previousRounds: z.array(z.object({ repair: repairSchema, reinspection: answersSchema.nullable() })).max(20).default([]),
  reinspection: answersSchema.nullable(),
});
const projectSchema = basisSchema.extend({
  manufacturer: z.string().max(150).optional(), acceptance: z.string().max(10).optional(),
  number: z.string().max(80), name: z.string().max(150), client: z.string().max(150),
});
const stateSchema = z.object({
  version: z.literal(1), scenario: z.enum(DEMO_SCENARIOS), revision: z.number().int().positive(),
  project: projectSchema, welds: z.array(weldSchema).max(DEMO_WELD_LIMIT),
  acceptedBasis: z.array(z.string()).max(DEMO_WELD_LIMIT).optional(),
  acknowledgments: z.object({ scope: z.boolean(), evidence: z.boolean(), findings: z.boolean() }),
  review: z.object({ revision: z.number().int().positive(), at: z.string() }).nullable(),
  release: z.object({ revision: z.number().int().positive(), at: z.string() }).nullable(),
  history: z.array(z.object({ id: z.string(), at: z.string(), action: z.enum(['project', 'basis', 'weld', 'inspection', 'repair', 'reinspection', 'review', 'release', 'reopen', 'acceptBasis']), reason: z.string().max(500).optional(), from: z.enum(['review', 'release']).optional(), weld: z.string().optional(), revision: z.number().int().positive() })).max(250),
}).transform(state => ({
  ...state,
  // V1 stored only the project defaults. Freeze the last known values on
  // load, before any project edits. Never overwrite an existing snapshot.
  welds: state.welds.map(weld => ({ ...weld, basis: weld.basis ?? basisSchema.parse(state.project) })),
}));
export type DemoEvidence = z.infer<typeof evidenceSchema>;
export type DemoAnswer = z.infer<typeof answerSchema>;
export type DemoAnswers = z.infer<typeof answersSchema>;
export type DemoWeld = z.infer<typeof stateSchema>['welds'][number];
export type DemoProject = z.infer<typeof projectSchema>;
export type DemoState = z.infer<typeof stateSchema>;
export type DemoAction = DemoState['history'][number]['action'];
export type DemoOutcome = 'uninspected' | 'conform' | 'not_conform' | 'reinspection';
export const demoStorageKey = (scenario: DemoScenario) => `wip.public-demo.v1:${scenario}`;
export function isDemoScenario(value: unknown): value is DemoScenario {
  return DEMO_SCENARIOS.includes(value as DemoScenario);
}
export function blankAnswers(): DemoAnswers {
  const answer = (): DemoAnswer => ({ result: '', note: '', evidence: [] });
  return { identification: answer(), surface: answer(), dimensions: answer() };
}
export function newDemoWeld(number: string, location = '', project?: DemoProject): DemoWeld {
  const basis = basisSchema.parse(project ?? {
    executionClass: '', template: '', drawing: '', material: '', wps: '', welder: '',
  });
  return { basis, id: crypto.randomUUID(), number: number.trim(), location: location.trim(), answers: blankAnswers(), repair: null, reinspection: null, previousRounds: [] };
}
// Deliberately an illustration with a DEMO watermark, never a real inspection photo.
const sampleSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" fill="#edf3fa"/><path d="M80 120H560V240H80Z" fill="#d3dfeb" stroke="#5d7186" stroke-width="3"/><path d="M320 120V240" stroke="#7791a8" stroke-width="14"/><path d="M314 130l12 10-12 10 12 10-12 10 12 10-12 10 12 10-12 10 12 10" fill="none" stroke="#fff" stroke-width="3"/><text x="320" y="72" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#172b40">DEMO</text><text x="320" y="310" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#5d7186">ILLUSTRATION · NO INSPECTION EVIDENCE</text></svg>';
// SVG image decoders expect UTF-8 bytes; btoa alone encodes the middle dot as Latin-1.
const sampleData = `data:image/svg+xml;base64,${btoa(String.fromCharCode(...new TextEncoder().encode(sampleSvg)))}`;
const legacySampleData = `data:image/svg+xml;base64,${btoa(sampleSvg)}`;
export function sampleEvidence(): DemoEvidence {
  return { id: crypto.randomUUID(), name: 'DEMO-illustration.svg', data: sampleData };
}
function completedAnswers(): DemoAnswers {
  return Object.fromEntries(CHECK_IDS.map(id => [id, { result: 'conform', note: '', evidence: [] }])) as DemoAnswers;
}
export function createDemoState(scenario: DemoScenario): DemoState {
  const project: DemoProject = scenario === 'project'
    ? { number: '', name: '', client: '', executionClass: '', template: '', drawing: '', material: '', wps: '', welder: '' }
    : { number: 'DEMO-2601', name: scenario === 'herstel' ? 'Trappenhuis West' : 'Staalhal Noord', client: 'Voorbeeld Bouwbedrijf', executionClass: 'EXC2', template: 'demo-vt-1', drawing: 'DEMO-TEK-01 · rev. B', material: 'S355 · demo', wps: 'DEMO-WPS-01', welder: 'Demo lasser 01' };
  // Built-in links must survive reload before the first save. Saved examples
  // keep their IDs; user-added welds still receive UUIDs from newDemoWeld.
  const welds = scenario === 'project' ? [] : ['L-001', 'L-002', 'L-003', 'L-004'].map((number, index) => ({ ...newDemoWeld(number, ['As A / kolomvoet', 'As A / ligger', 'As B / kolomvoet', 'As B / ligger'][index], project), id: `demo-v1-${scenario}-${number}`, answers: index < 2 ? completedAnswers() : blankAnswers() }));
  if (scenario === 'herstel') {
    welds[2].answers = completedAnswers();
    welds[2].answers.surface = { result: 'not_conform', note: 'DEMO: zichtbare onregelmatigheid; herstel en herinspectie nodig.', evidence: [sampleEvidence()] };
    welds[3].answers = completedAnswers();
  }
  return { version: 1, scenario, revision: 1, project, welds, acknowledgments: { scope: false, evidence: false, findings: false }, review: null, release: null, history: [] };
}
export function validateDemoState(value: unknown, scenario: DemoScenario): DemoState | null {
  const parsed = stateSchema.safeParse(value);
  if (!parsed.success || parsed.data.scenario !== scenario) return null;
  if (new Set(parsed.data.welds.map(weld => weld.id)).size !== parsed.data.welds.length) return null;
  return parsed.data;
}
export function readDemoState(scenario: DemoScenario, storage: Pick<Storage, 'getItem'>): { state: DemoState; unavailable: boolean } {
  try {
    const raw = storage.getItem(demoStorageKey(scenario));
    if (!raw) return { state: createDemoState(scenario), unavailable: false };
    // Repair only the exact old built-in illustration, preserving uploaded files and demo history.
    const state = validateDemoState(JSON.parse(raw, (key, value: unknown) => key === 'data' && value === legacySampleData ? sampleData : value), scenario);
    return { state: state || createDemoState(scenario), unavailable: !state };
  } catch { return { state: createDemoState(scenario), unavailable: true }; }
}
export function persistDemoState(state: DemoState, storage: Pick<Storage, 'setItem'>): void {
  if (!validateDemoState(state, state.scenario)) throw new Error('Invalid demonstration state');
  const serialized = JSON.stringify(state);
  if (serialized.length > 4_000_000) throw new Error('Demonstration storage limit reached');
  storage.setItem(demoStorageKey(state.scenario), serialized);
}
export function answerComplete(answer: DemoAnswer, id: DemoCheckId): boolean {
  if (!answer.result) return false;
  if (answer.result === 'not_applicable') return id === 'dimensions' && Boolean(answer.note.trim());
  if (answer.result === 'not_conform') return Boolean(answer.note.trim()) && answer.evidence.length > 0;
  return answer.result === 'conform';
}
export const answersComplete = (answers: DemoAnswers) => CHECK_IDS.every(id => answerComplete(answers[id], id));
// A proposal is a form hint, never a stored result. Starting from a saved
// draft, an earlier inspection or a repair must preserve every blank field.
export function demoGreenProposals(weld: DemoWeld, draft: DemoAnswers): DemoCheckId[] {
  if (weld.repair || weld.reinspection || weld.previousRounds.length) return [];
  if (CHECK_IDS.some(id => {
    const saved = weld.answers[id];
    return saved.result || saved.note || saved.evidence.length;
  })) return [];
  return CHECK_IDS.filter(id => !draft[id].result);
}
export function weldOutcome(weld: DemoWeld): DemoOutcome {
  if (weld.repair) {
    if (!weld.reinspection || !answersComplete(weld.reinspection)) return 'reinspection';
    return CHECK_IDS.some(id => weld.reinspection![id].result === 'not_conform') ? 'not_conform' : 'conform';
  }
  if (!answersComplete(weld.answers)) return 'uninspected';
  return CHECK_IDS.some(id => weld.answers[id].result === 'not_conform') ? 'not_conform' : 'conform';
}
export function nextInspection(state: DemoState, currentId?: string): DemoWeld | undefined {
  const pending = state.welds.filter(weld => weld.id !== currentId && ['uninspected', 'reinspection'].includes(weldOutcome(weld)));
  const currentIndex = state.welds.findIndex(weld => weld.id === currentId);
  return pending.find(weld => state.welds.indexOf(weld) > currentIndex) || pending[0];
}
// Filters share the outcome codes used in the report. Pick the next actual task,
// including saved examples opened at a later point in the repair cycle.
export type DemoWeldFilter = Exclude<DemoOutcome, 'conform'> | 'all';
export function demoWorkList(state: DemoState, selection?: DemoWeldFilter, search = '') {
  const rows = state.welds.map(weld => ({ weld, outcome: weldOutcome(weld) }));
  const counts = { all: rows.length, uninspected: 0, not_conform: 0, reinspection: 0, conform: 0 };
  for (const row of rows) counts[row.outcome]++;
  const pending = rows.find(row => row.outcome === 'uninspected' || row.outcome === 'reinspection');
  const defaultFilter: DemoWeldFilter = pending
    ? pending.outcome === 'reinspection' ? 'reinspection' : 'uninspected'
    : counts.not_conform ? 'not_conform' : 'all';
  const filter = selection ?? defaultFilter;
  const normalize = (text: string) => text.toLocaleLowerCase().replace(/[\s\-‐‑–]/g, '');
  const query = normalize(search);
  const visible = rows.filter(({ weld, outcome }) =>
    (filter === 'all' || outcome === filter) && normalize(`${weld.number} ${weld.location}`).includes(query));
  const next = visible.find(row => row.outcome === 'uninspected' || row.outcome === 'reinspection')
    ?? visible.find(row => row.outcome === 'not_conform');
  return { counts, filter, visible, next };
}

// Compute both the label and the actual destination from the same prospective save.
export function afterInspection(state: DemoState, updated: DemoWeld) {
  const next = nextInspection(state, updated.id);
  if (next) return { page: 'inspection', id: next.id } as const;
  const open = state.welds.some(weld => weldOutcome(weld.id === updated.id ? updated : weld) === 'not_conform');
  return { page: open ? 'deviations' : 'report' } as const;
}

export function changedBasis(weld: DemoWeld, project: DemoProject) {
  return (Object.keys(weld.basis) as (keyof DemoWeld['basis'])[]).filter(key => weld.basis[key] !== project[key]);
}

export function acceptsBasis(state: DemoState, weld: DemoWeld): boolean {
  return !changedBasis(weld, state.project).length || Boolean(state.acceptedBasis?.includes(weld.id));
}

function historyEntry(state: DemoState, event: Omit<DemoState['history'][number], 'id' | 'at'>) {
  return [...state.history, { ...event, id: crypto.randomUUID(), at: new Date().toISOString() }].slice(-250);
}

// A checkbox can acknowledge a historical snapshot but never change its contents.
export function acceptBasis(state: DemoState, id: string, checked: boolean): DemoState {
  const weld = state.welds.find(item => item.id === id);
  if (!weld || !changedBasis(weld, state.project).length || state.review?.revision === state.revision) {
    throw new Error('Review the changed basis before confirming the dossier');
  }
  const accepted = (state.acceptedBasis || []).filter(key => key !== id);
  return { ...state, acceptedBasis: checked ? [...accepted, id] : accepted,
    history: checked ? historyEntry(state, { action: 'acceptBasis', revision: state.revision, weld: weld.number }) : state.history };
}

export function reopenDemo(state: DemoState, reason: string): DemoState {
  if (!reason.trim() || reason.trim().length > 500 || state.review?.revision !== state.revision) throw new Error('A reason and current review are required');
  return { ...state, review: null, release: null, acceptedBasis: [],
    acknowledgments: { scope: false, evidence: false, findings: false },
    history: historyEntry(state, { action: 'reopen', revision: state.revision, reason: reason.trim(),
      from: state.release?.revision === state.revision ? 'release' : 'review' }) };
}

export const demoReportBasis = (project: DemoProject) => ({
  manufacturer: (project.manufacturer ?? 'DEMO Steel').trim(),
  acceptance: (project.acceptance ?? 'C').trim(),
});
export function demoSourceReady(state: DemoState): boolean {
  const basis = demoReportBasis(state.project);
  if (basis.manufacturer.length < 2 || !basis.acceptance) return false;
  return Boolean(state.project.number.trim() && state.project.name.trim() && state.project.client.trim() && state.project.executionClass && state.project.template && state.project.drawing.trim()) && state.welds.length > 0 && state.welds.every(weld => weldOutcome(weld) === 'conform');
}
export function canReviewDemo(state: DemoState): boolean {
  return demoSourceReady(state) && state.welds.every(weld => acceptsBasis(state, weld)) && ACKNOWLEDGMENTS.every(key => state.acknowledgments[key]);
}
export function canReleaseDemo(state: DemoState): boolean {
  return canReviewDemo(state) && state.review?.revision === state.revision;
}
export function changeDemoSource(state: DemoState, update: Partial<Pick<DemoState, 'project' | 'welds'>>, action: DemoAction, weld?: string): DemoState {
  const projectChanged = update.project !== undefined && JSON.stringify(update.project) !== JSON.stringify(state.project);
  const weldsChanged = update.welds !== undefined && JSON.stringify(update.welds) !== JSON.stringify(state.welds);
  if (!projectChanged && !weldsChanged) return state;
  const revision = state.revision + 1;
  const prior = state.review?.revision === state.revision
    ? { ...state, history: historyEntry(state, { action: 'reopen', revision: state.revision, from: state.release?.revision === state.revision ? 'release' : 'review' }) }
    : state;
  return { ...state, ...update, revision, acceptedBasis: [], acknowledgments: { scope: false, evidence: false, findings: false }, history: historyEntry(prior, { action, weld, revision }) };
}
export function reviewDemo(state: DemoState): DemoState {
  if (!canReviewDemo(state) || state.review?.revision === state.revision) throw new Error('Demo dossier is not ready for review');
  const at = new Date().toISOString();
  return { ...state, review: { revision: state.revision, at }, history: [...state.history, { id: crypto.randomUUID(), at, action: 'review' as const, revision: state.revision }].slice(-250) };
}
export function releaseDemo(state: DemoState): DemoState {
  if (!canReleaseDemo(state) || state.release?.revision === state.revision) throw new Error('Demo review does not match the source revision');
  const at = new Date().toISOString();
  return { ...state, release: { revision: state.revision, at }, history: [...state.history, { id: crypto.randomUUID(), at, action: 'release' as const, revision: state.revision }].slice(-250) };
}
