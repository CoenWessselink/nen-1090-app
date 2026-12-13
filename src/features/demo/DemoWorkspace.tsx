import { marketingUrl } from '@/lib/publicSite';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useBlocker, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, ChevronRight, ClipboardCheck, FileCheck2, FlaskConical, FolderPlus, LogIn, RotateCcw, ShieldCheck, Wrench, X } from 'lucide-react';
import { LanguageSelect, t, useLanguage, getLocale } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/confirm-dialog/ConfirmDialog';
import {
  ACKNOWLEDGMENTS, CHECK_IDS, DEMO_SCENARIOS, answerComplete, answersComplete, blankAnswers,
  canReleaseDemo, canReviewDemo, changeDemoSource, createDemoState, demoSourceReady, isDemoScenario,
  afterInspection, demoWorkList, newDemoWeld, persistDemoState, readDemoState, releaseDemo, reviewDemo, sampleEvidence, weldOutcome,
  type DemoAnswers, type DemoCheckId, type DemoEvidence, type DemoOutcome, type DemoProject, type DemoScenario, type DemoState, type DemoWeld, type DemoWeldFilter,
} from './demoModel';
import './demo.css';

type Step = 1 | 2 | 3 | 4;
type Commit = (next: DemoState) => boolean;
const scenarioTitle = (id: DemoScenario) => ({ project: t('Begin een nieuw project'), inspectie: t('Ga verder met inspecteren'), herstel: t('Volg een afwijking op') })[id];
const checkTitle = (id: DemoCheckId) => ({ identification: t('Identificatie en tekening'), surface: t('Visuele controle'), dimensions: t('Afmetingen volgens tekening') })[id];
const outcomeLabel = (outcome: DemoOutcome) => ({ uninspected: t('Te controleren'), conform: t('Conform'), not_conform: t('Afwijking'), reinspection: t('Herinspectie') })[outcome];
function Note({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={`demo-note${error ? ' demo-note-error' : ''}`} role={error ? 'alert' : 'status'}>{children}</div>;
}
function Status({ weld }: { weld: DemoWeld }) { const outcome = weldOutcome(weld); return <span className={`demo-status demo-status-${outcome}`}>{outcomeLabel(outcome)}</span>; }
function Header({ language }: { language: string }) {
  return <header className="demo-header"><a className="demo-brand" href={`/demo?lang=${language}`}><img src="/weldinspect-logo.svg" alt="WeldInspectPro" width="172" height="40" /></a><div className="demo-header-actions"><LanguageSelect /><a className="btn btn-secondary demo-pricing" href={marketingUrl('pricing', language)}>{t('Tarieven')}</a><a className="btn btn-secondary demo-login" href={`/login?lang=${language}`}><LogIn size={17} aria-hidden="true" />{t('Inloggen')}</a><a className="btn btn-primary demo-start" href={marketingUrl('trial', language)}>{t('Eigen bedrijf starten')}</a></div></header>;
}
export function DemoWorkspace() {
  const language = useLanguage();
  const [params, setParams] = useSearchParams();
  const scenario = params.get('scenario');
  useEffect(() => {
    const title = document.title;
    document.title = `WeldInspectPro · ${t('Interactieve demo')}`;
    return () => { document.title = title; };
  }, [language]);
  if (isDemoScenario(scenario)) return <DemoSession key={scenario} scenario={scenario} />;
  return <div className="demo-root"><Header language={language} /><main className="demo-choose"><div className="demo-kicker"><FlaskConical size={18} /> {t('Interactieve demo')}</div><h1>{t('Ervaar de hele inspectieflow.')}</h1><p className="demo-lead">{t('Kies een voorbeeld en werk zelf van project naar rapport. Je wijzigingen blijven bij dit voorbeeld in deze browser bewaard.')}</p><div className="demo-choice-grid">{DEMO_SCENARIOS.map((id, index) => <Card key={id} className="demo-choice"><span className="demo-choice-number">0{index + 1}</span>{index === 0 ? <FolderPlus size={30} /> : index === 1 ? <ClipboardCheck size={30} /> : <Wrench size={30} />}<h2>{scenarioTitle(id)}</h2><p>{id === 'project' ? t('Vul de projectgegevens in, kies uitgangspunten en registreer je eerste las.') : id === 'inspectie' ? t('Neem Staalhal Noord over. Twee lassen wachten nog op jouw controle.') : t('Leg herstel vast, voer de herinspectie uit en rond het demorapport af.')}</p><Button data-testid={`demo-scenario-${id}`} onClick={() => setParams({ scenario: id, step: id === 'project' ? '1' : '3', lang: language })}>{t('Open dit voorbeeld')} <ArrowRight size={17} /></Button></Card>)}</div><div className="demo-boundary"><ShieldCheck size={22} /><p>{t('Fictieve gegevens. Geen account nodig. Er worden geen klantgegevens, betalingen of officiële vrijgaven aangemaakt. Gebruik alleen voorbeeldbestanden.')}</p></div></main></div>;
}
function DemoSession({ scenario }: { scenario: DemoScenario }) {
  const language = useLanguage();
  const [params, setParams] = useSearchParams();
  const loaded = useRef<ReturnType<typeof readDemoState> | null>(null);
  if (!loaded.current) {
    try { loaded.current = readDemoState(scenario, window.localStorage); }
    catch { loaded.current = { state: createDemoState(scenario), unavailable: true }; }
  }
  const [state, setState] = useState(loaded.current.state);
  const [resetCount, setResetCount] = useState(0);
  const [error, setError] = useState(loaded.current.unavailable ? t('Dit voorbeeld kon niet worden teruggelezen. Je kunt opnieuw beginnen; andere voorbeelden blijven bewaard.') : '');
  const [notice, setNotice] = useState('');
  const [dirty, setDirtyState] = useState(false);
  const dirtyRef = useRef(false);
  function setDirty(value: boolean) { dirtyRef.current = value; setDirtyState(value); }
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (!dirtyRef.current) return false;
    if (currentLocation.pathname !== nextLocation.pathname) return true;
    const current = new URLSearchParams(currentLocation.search), next = new URLSearchParams(nextLocation.search);
    return ['scenario', 'step', 'weld', 'view'].some(key => current.get(key) !== next.get(key));
  });
  const [confirm, setConfirm] = useState<{ kind: 'reset' | 'leave' | 'release'; action: () => void } | null>(null);
  const [showGuide, setShowGuide] = useState(() => !params.get('weld')); 
  const projectConfigured = Boolean(state.project.number.trim() && state.project.name.trim() && state.project.client.trim());
  const requestedStep = ([1, 2, 3, 4].includes(Number(params.get('step'))) ? Number(params.get('step')) : scenario === 'project' ? 1 : 3) as Step;
  const step = requestedStep === 2 && !projectConfigured ? 1 : requestedStep;
  const weldId = params.get('weld');
  const view = params.get('view');
  const weld = state.welds.find(item => item.id === weldId);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const commit: Commit = (next) => {
    try {
      persistDemoState(next, window.localStorage);
      setState(next); setDirty(false); setError(''); setNotice(t('Demo bewaard in deze browser.'));
      return true;
    } catch { setError(t('Bewaren in deze browser is niet gelukt. Je invoer blijft staan. Maak ruimte vrij of sta lokale opslag toe en probeer opnieuw.')); return false; }
  };
  function go(nextStep: Step, nextWeld?: string, nextView?: string) {
    setParams({ scenario, step: String(nextStep), lang: language, ...(nextWeld ? { weld: nextWeld } : {}), ...(nextView ? { view: nextView } : {}) });
    if (nextWeld) setShowGuide(false);
    setNotice(''); window.scrollTo(0, 0);
  }
  function guarded(action: () => void) { action(); }
  function reset() {
    const fresh = createDemoState(scenario);
    if (commit(fresh)) { setConfirm(null); setResetCount(n => n + 1); setShowGuide(true); go(scenario === 'project' ? 1 : 3); }
  }
  const sourceReady = demoSourceReady(state);
  const released = state.release?.revision === state.revision && canReleaseDemo(state);
  const sourceConfigured = Boolean(projectConfigured && state.project.executionClass && state.project.template && state.project.drawing.trim());
  function openBasis() { go(projectConfigured ? 2 : 1); }
  const pending = state.welds.filter(item => weldOutcome(item) !== 'conform').length;
  const listVisible = step === 3 && !weld && view !== 'new';
  const repairView = view === 'repair' && weld && weldOutcome(weld) === 'not_conform';
  function guide(message: string) {
    return showGuide && <aside className="demo-guide">
      <div><strong>{t('Probeer het zelf')} · {t('Stap {step} van 4', { step })}</strong><p>{message}</p></div>
      <button type="button" aria-label={t('Rondleiding sluiten')} onClick={() => setShowGuide(false)}><X size={18} /></button>
    </aside>;
  }
  return <div className={`demo-root${step === 3 && weld ? ' demo-inspecting' : ''}`}><Header language={language} /><aside className="demo-bar" aria-label={t('Demobediening')}><div><strong><FlaskConical size={16} /> DEMO · {scenarioTitle(scenario)}</strong><span>{t('Fictieve gegevens · alleen in deze browser')}</span></div><div className="demo-bar-actions"><Button variant="ghost" onClick={() => guarded(() => setParams({ lang: language }))}>{t('Ander voorbeeld')}</Button><Button variant="ghost" onClick={() => setShowGuide(!showGuide)}>{t('Rondleiding')}</Button><Button variant="ghost" onClick={() => setConfirm({ kind: 'reset', action: reset })}><RotateCcw size={15} />{t('Opnieuw beginnen')}</Button></div></aside><main className="demo-main"><div className="demo-project-heading"><div><p className="demo-kicker">{state.project.number || t('Nieuw project')} · DEMO</p><h1>{state.project.name || t('Start je project')}</h1><p>{state.project.client || t('Projectgegevens invullen')}</p></div><span className="demo-project-version">{t('Bronversie {revision}', { revision: state.revision })}</span></div><nav className="demo-steps" aria-label={t('Projectstappen')}>{([1, 2, 3, 4] as Step[]).map((value) => <button key={value}
      type={step === 1 && value === 2 ? 'submit' : 'button'}
      form={step === 1 && value === 2 ? 'demo-project-form' : undefined}
      className={value === step ? 'active' : ''} aria-current={value === step ? 'step' : undefined} onClick={step === 1 && value === 2 ? undefined : () => guarded(() => go(value))}><span>{value}</span><b className="demo-step-full">{[t('Project'), t('Uitgangspunten'), t('Lassen controleren'), t('Rapportage')][value - 1]}</b><b className="demo-step-short">{[t('Project'), t('Basis'), t('Lassen'), t('Rapport')][value - 1]}</b><ChevronRight size={16} /></button>)}</nav>
      {!listVisible && guide(
        step === 1 ? t('Vul drie basisgegevens in. Bij de volgende stap kies je de uitgangspunten voor alle lassen.')
        : step === 2 ? t('Kies bewust de uitvoeringsklasse en het demotemplate. Deze instellingen worden overgenomen bij nieuwe lassen.')
        : step === 4 ? t('Los open punten op, bevestig elk dossieronderdeel en voer daarna de afzonderlijke demobeoordeling en demovrijgave uit.')
        : !sourceConfigured ? t('Vul eerst de uitgangspunten aan.')
        : view === 'new' ? t('Leg de las vast. De uitgangspunten van dit project worden overgenomen.')
        : weld && weldOutcome(weld) === 'not_conform' ? t('Beschrijf het herstel en voeg ten minste één bewijsbestand toe.')
        : t('Werk de controlepunten per las af. Je resultaten en bewijs blijven bij de juiste las.')
      )}
      {error && <Note error>{error}</Note>}{notice && <Note>{notice}</Note>}
      {step <= 2 && <ProjectForm key={`${step}:${state.project.number}`} project={state.project} step={step as 1 | 2} onDirty={setDirty} onSave={(project) => { if (commit(changeDemoSource(state, { project }, step === 1 ? 'project' : 'basis'))) go(step === 1 ? 2 : 3); }} />}
      {step === 3 && !sourceConfigured && (view === 'new' || weld) && <Card className="demo-card"><h2>{t('Vul eerst de uitgangspunten aan.')}</h2><p>{t('Nieuwe lassen nemen deze projectinstellingen over. Elke controle blijft een bewuste beoordeling.')}</p><Button onClick={openBasis}>{t('Uitgangspunten openen')}<ArrowRight size={17} /></Button></Card>}
      {step === 3 && sourceConfigured && view === 'new' && <NewWeldForm state={state} onDirty={setDirty} onCancel={() => guarded(() => go(3))} onSave={(item, inspect) => { const next = changeDemoSource(state, { welds: [...state.welds, item] }, 'weld', item.number); if (!commit(next)) return false; go(3, inspect ? item.id : undefined, inspect ? undefined : 'new'); return true; }} />}
      {step === 3 && sourceConfigured && weld && view !== 'new' && <InspectionForm
        key={`${weld.id}:${view || 'inspect'}:${weld.repair?.at || ''}`}
        weld={weld} state={state} repairView={repairView} onDirty={setDirty}
        onBack={() => guarded(() => go(3))} onRepair={() => guarded(() => go(3, weld.id, 'repair'))}
        onSave={(updated, nextItem, action) => {
          const next = changeDemoSource(state, { welds: state.welds.map(item => item.id === updated.id ? updated : item) }, action, weld.number);
          if (!commit(next)) return false;
          if (action === 'repair') go(3, weld.id);
          else if (nextItem) {
            const destination = afterInspection(next, updated);
            if (destination.page === 'inspection') go(3, destination.id);
            else go(destination.page === 'deviations' ? 3 : 4);
          }
          return true;
        }}
      />}
      {listVisible && <WeldList key={resetCount} state={state} sourceConfigured={sourceConfigured} guide={guide} onOpen={(id) => go(3, id)} onAdd={() => go(3, undefined, 'new')} onReport={() => go(4)} onBasis={openBasis} />}
      {step === 4 && <ReportPanel state={state} onWeld={(id) => go(3, id)} onBasis={openBasis} onNew={() => go(3, undefined, 'new')} onAcknowledge={(key, checked) => { commit({ ...state, acknowledgments: { ...state.acknowledgments, [key]: checked }, review: null, release: null }); }} onReview={() => { if (canReviewDemo(state)) commit(reviewDemo(state)); }} onRelease={() => setConfirm({ kind: 'release', action: () => { if (canReleaseDemo(state) && commit(releaseDemo(state))) setConfirm(null); } })} />}
      <footer className="demo-footer"><span>{t('{count} lassen · {pending} open', { count: state.welds.length, pending })}</span><span>{released ? t('Demovrijgave vastgelegd') : sourceReady ? t('Klaar voor demobeoordeling') : t('Dossier in opbouw')}</span></footer>
    </main><ConfirmDialog open={Boolean(confirm) || blocker.state === 'blocked'} title={confirm?.kind === 'reset' ? t('Dit voorbeeld opnieuw beginnen?') : confirm?.kind === 'release' ? t('Demorapport vrijgeven?') : t('Niet-opgeslagen invoer verlaten?')} description={confirm?.kind === 'reset' ? t('Alleen dit voorbeeld wordt teruggezet. Wijzigingen in andere voorbeelden blijven bewaard.') : confirm?.kind === 'release' ? t('Je legt een gesimuleerde vrijgave vast voor de huidige bronversie. Het rapport blijft gemarkeerd als DEMO en heeft geen officiële status.') : t('De invoer sinds de laatste keer opslaan gaat verloren. Je bewaarde demo blijft beschikbaar.')} confirmLabel={confirm?.kind === 'reset' ? t('Dit voorbeeld terugzetten') : confirm?.kind === 'release' ? t('Demovrijgave bevestigen') : t('Invoer verlaten')} danger={confirm?.kind !== 'release'} onConfirm={() => { if (!confirm && blocker.state === 'blocked') { setDirty(false); blocker.proceed(); return; } const action = confirm?.action; if (confirm?.kind === 'leave') setConfirm(null); action?.(); }} onClose={() => { setConfirm(null); if (blocker.state === 'blocked') blocker.reset(); }} /></div>;
}
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="demo-field"><span>{label}</span>{children}</label>; }
function ProjectForm({ project, step, onSave, onDirty }: { project: DemoProject; step: 1 | 2; onSave: (project: DemoProject) => void; onDirty: (dirty: boolean) => void }) {
  const [form, setForm] = useState(project);
  const [formError, setFormError] = useState('');
  const patch = <K extends keyof DemoProject>(key: K, value: DemoProject[K]) => { setForm(previous => ({ ...previous, [key]: value })); onDirty(true); };
  return <form id="demo-project-form" className="demo-setup-grid" onSubmit={event => { event.preventDefault(); if (!form.number.trim() || !form.name.trim() || !form.client.trim()) { setFormError(t('Vul projectnummer, projectnaam en opdrachtgever in.')); return; } if (step === 2 && (!form.executionClass || !form.template || !form.drawing.trim())) { setFormError(t('Vul eerst de uitgangspunten aan.')); return; } setFormError(''); onSave({ ...form, number: form.number.trim(), name: form.name.trim(), client: form.client.trim(), drawing: form.drawing.trim() }); }}><Card className="demo-card"><div className="demo-section-heading"><span className="demo-kicker">{t('Stap {step} van 4', { step })}</span><h2>{step === 1 ? t('Begin met de basis.') : t('Leg één keer je uitgangspunten vast.')}</h2><p>{step === 1 ? t('Deze gegevens komen terug op je laslijst en rapport.') : t('Nieuwe lassen nemen deze projectinstellingen over. Elke controle blijft een bewuste beoordeling.')}</p></div>{formError && <Note error>{formError}</Note>}{step === 1 ? <div className="demo-form-grid"><Field label={t('Projectnummer')}><Input value={form.number} onChange={event => patch('number', event.target.value)} required maxLength={80} placeholder="DEMO-2602" /></Field><Field label={t('Projectnaam')}><Input value={form.name} onChange={event => patch('name', event.target.value)} required maxLength={150} /></Field><Field label={t('Opdrachtgever')}><Input value={form.client} onChange={event => patch('client', event.target.value)} required maxLength={150} /></Field></div> : <div className="demo-form-grid"><Field label={t('Uitvoeringsklasse')}><select required value={form.executionClass} onChange={event => patch('executionClass', event.target.value as DemoProject['executionClass'])}><option value="">{t('Maak een keuze')}</option>{['EXC1', 'EXC2', 'EXC3', 'EXC4'].map(value => <option key={value}>{value}</option>)}</select></Field><Field label={t('Inspectietemplate')}><select required value={form.template} onChange={event => patch('template', event.target.value as DemoProject['template'])}><option value="">{t('Maak een keuze')}</option><option value="demo-vt-1">{t('Visuele controle · demotemplate v1')}</option></select></Field><Field label={t('Tekening en revisie')}><Input required value={form.drawing} onChange={event => patch('drawing', event.target.value)} maxLength={150} placeholder="DEMO-TEK-01 · rev. B" /></Field><details className="demo-form-details"><summary>{t('Standaardwaarden voor nieuwe lassen')}</summary><Field label={t('Materiaal')}><Input value={form.material} onChange={event => patch('material', event.target.value)} maxLength={100} /></Field><Field label={t('WPS')}><Input value={form.wps} onChange={event => patch('wps', event.target.value)} maxLength={100} /></Field><Field label={t('Lasser')}><Input value={form.welder} onChange={event => patch('welder', event.target.value)} maxLength={100} /></Field></details></div>}<div className="demo-form-actions"><span>{t('Pas bewaard na opslaan')}</span><Button type="submit">{step === 1 ? t('Verder naar uitgangspunten') : t('Opslaan en naar lassen')}<ArrowRight size={17} /></Button></div></Card><Card className="demo-side-card"><span className="demo-kicker">{t('Jouw project')}</span><h3>{form.name || t('Nieuw project')}</h3><dl><dt>{t('Projectnummer')}</dt><dd>{form.number || '—'}</dd><dt>{t('Opdrachtgever')}</dt><dd>{form.client || '—'}</dd><dt>{t('Uitvoeringsklasse')}</dt><dd>{form.executionClass || t('Nog kiezen')}</dd></dl><Note>{t('Dit demotemplate toont het werkproces. Het is geen normtekst of projectspecifieke acceptatiebasis.')}</Note></Card></form>;
}
function NewWeldForm({ state, onSave, onCancel, onDirty }: { state: DemoState; onSave: (weld: DemoWeld, inspect: boolean) => boolean; onCancel: () => void; onDirty: (dirty: boolean) => void }) {
  const [number, setNumber] = useState(''); const [location, setLocation] = useState(''); const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!number.trim()) { setError(t('Vul een lasnummer in.')); return; }
    if (state.welds.some(item => item.number.toLowerCase() === number.trim().toLowerCase())) { setError(t('Dit lasnummer bestaat al in dit project.')); return; }
    const inspect = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') !== 'another';
    const saved = onSave(newDemoWeld(number, location, state.project), inspect);
    if (saved && !inspect) { setNumber(''); setLocation(''); }
  }
  return <Card className="demo-card"><Button variant="ghost" onClick={onCancel}><ArrowLeft size={16} />{t('Terug naar de laslijst')}</Button><h2>{t('Een las toevoegen')}</h2>{error && <Note error>{error}</Note>}<form onSubmit={submit}><div className="demo-form-grid"><Field label={t('Lasnummer')}><Input value={number} maxLength={50} required onChange={event => { setNumber(event.target.value); onDirty(true); }} /></Field><Field label={t('Locatie of samenstelling')}><Input value={location} maxLength={150} onChange={event => { setLocation(event.target.value); onDirty(true); }} /></Field></div><div className="demo-inherited"><strong>{t('Overgenomen uit dit project')}</strong><span>{[state.project.executionClass, state.project.drawing, state.project.material, state.project.wps, state.project.welder].filter(Boolean).join(' · ') || t('Vul eerst de uitgangspunten aan.')}</span></div><div className="demo-form-actions"><Button type="submit" variant="secondary" name="action" value="another">{t('Opslaan en nog een las')}</Button><Button type="submit" name="action" value="inspect">{t('Opslaan en controleren')}<ArrowRight size={17} /></Button></div></form></Card>;
}
function WeldList({ state, sourceConfigured, guide, onOpen, onAdd, onReport, onBasis }: {
  state: DemoState;
  sourceConfigured: boolean;
  guide: (message: string) => ReactNode;
  onOpen: (id: string) => void;
  onAdd: () => void;
  onReport: () => void;
  onBasis: () => void;
}) {
  const [selection, setSelection] = useState<DemoWeldFilter>();
  const [search, setSearch] = useState('');
  const { counts, filter, visible, next } = demoWorkList(state, selection, search);
  const filters: [DemoWeldFilter, string][] = [
    ['uninspected', t('Te controleren')], ['not_conform', t('Afwijkingen')],
    ['reinspection', t('Herinspectie')], ['all', t('Alle lassen')],
  ];
  const complete = counts.all > 0 && counts.all === counts.conform;
  const guidance = !sourceConfigured ? t('Vul eerst de uitgangspunten aan.')
    : !counts.all ? t('Leg de las vast. De uitgangspunten van dit project worden overgenomen.')
    : !visible.length ? t('Bekijk alle lassen om de filters te wissen en verder te gaan.')
    : complete ? t('Controleer nu de dossierpunten en het rapport. Beoordeling en vrijgave blijven afzonderlijke stappen.')
    : next?.outcome === 'not_conform' ? t('Open {weld}, bekijk de afwijking en leg het herstel met bewijs vast. Daarna volgt de herinspectie.', { weld: next.weld.number })
    : next?.outcome === 'reinspection' ? t('Beoordeel de drie controlepunten van {weld} opnieuw. De oorspronkelijke bevinding blijft bewaard.', { weld: next.weld.number })
    : next ? t('Werk de controlepunten per las af. Je resultaten en bewijs blijven bij de juiste las.')
    : t('Bekijk alle lassen om de filters te wissen en verder te gaan.');

  function showAll() {
    setSearch('');
    setSelection('all');
  }

  return <>
    {guide(guidance)}
    <div className="demo-work-heading">
      <div><h2>{t('Lassen controleren')}</h2><p>{t('{done} van {total} lassen conform', { done: counts.conform, total: counts.all })}</p></div>
      {sourceConfigured && counts.all > 0 && <div className="demo-toolbar">
        <Button variant="secondary" onClick={onAdd}>{t('Las toevoegen')}</Button>
        {next ? <Button onClick={() => onOpen(next.weld.id)}>
          {next.outcome === 'not_conform' ? t('Afwijking bij {weld} openen', { weld: next.weld.number })
            : next.outcome === 'reinspection' ? t('Herinspectie openen') : t('Volgende las controleren')}
          <ArrowRight size={16} />
        </Button> : complete ? <Button onClick={onReport}>{t('Naar rapportage')}<ArrowRight size={16} /></Button>
          : visible.length > 0 && <Button onClick={showAll}>{t('Alle lassen bekijken')}</Button>}
      </div>}
    </div>
    {!sourceConfigured ? <Note><span>{t('Vul eerst de uitgangspunten aan.')}</span> <Button variant="secondary" onClick={onBasis}>{t('Uitgangspunten openen')}</Button></Note> :
    <Card className="demo-card demo-worklist">
      {counts.all > 0 && <>
        <div className="demo-list-controls">
          <div className="demo-filter-tabs" role="group" aria-label={t('Lasfilter')}>
            {filters.map(([key, label]) => <button type="button" key={key} aria-pressed={filter === key} onClick={() => setSelection(key)}>
              {label} <span>{counts[key]}</span>
            </button>)}
          </div>
          <Input type="search" aria-label={t('Zoek een las')} placeholder={t('Zoek op nummer of locatie')} value={search} onChange={event => setSearch(event.target.value)} />
        </div>
        <div className="demo-table-heading"><span>{t('Las / locatie')}</span><span>{t('Uitgangspunten')}</span><span>{t('Status')}</span><span>{t('Volgende actie')}</span></div>
      </>}
      {visible.map(({ weld, outcome }) => <article className="demo-weld-row" key={weld.id}>
        <div><strong>{weld.number}</strong><small>{weld.location || '—'}</small></div>
        <div className="demo-weld-basis">{weld.basis.executionClass || '—'}<small>{weld.basis.wps || '—'}</small></div>
        <Status weld={weld} />
        <Button variant="secondary" onClick={() => onOpen(weld.id)}>
          {outcome === 'not_conform' ? t('Afwijking opvolgen') : outcome === 'reinspection' ? t('Herinspecteren') : outcome === 'conform' ? t('Controle bekijken') : t('Controleren')}
          <ChevronRight size={15} />
        </Button>
      </article>)}
      {!visible.length && <div className="demo-empty">
        <ClipboardCheck size={32} />
        <h3 aria-live="polite">{counts.all ? t('Geen lassen in deze selectie.') : t('Voeg je eerste las toe.')}</h3>
        <p>{counts.all ? t('Bekijk alle lassen om de filters te wissen en verder te gaan.') : t('Projectinstellingen worden automatisch meegenomen. De inspectie begint met lege beoordelingen.')}</p>
        {counts.all ? <Button variant="secondary" onClick={showAll}>{t('Alle lassen bekijken')}</Button>
          : <Button onClick={onAdd}>{t('Las toevoegen')}</Button>}
      </div>}
    </Card>}
  </>;
}
function EvidencePicker({ evidence, onChange, onBusy, label }: { evidence: DemoEvidence[]; onChange: (items: DemoEvidence[]) => void; onBusy?: (busy: boolean) => void; label: string }) {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const readerRef = useRef<FileReader | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; readerRef.current?.abort(); }; }, []);
  async function addFile(file?: File) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 1_000_000) { setError(t('Kies een JPG-, PNG- of WebP-afbeelding van maximaal 1 MB.')); return; }
    setError(''); setLoading(true); onBusy?.(true);
    try {
      const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); readerRef.current = reader; reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.onabort = reject; reader.readAsDataURL(file); });
      if (mounted.current) onChange([...evidence, { id: crypto.randomUUID(), name: file.name.slice(0, 200), data }]);
    } catch { if (mounted.current) setError(t('De afbeelding kon niet worden gelezen. Kies het bestand opnieuw.')); }
    finally { if (mounted.current) { setLoading(false); onBusy?.(false); } }
  }
  return <div className="demo-evidence"><strong>{label}</strong><p>{t('Gebruik een voorbeeldillustratie of een eigen voorbeeldbestand. Dit bestand verlaat je browser niet.')}</p><div className="demo-evidence-grid">{evidence.map(item => <figure key={item.id}><img src={item.data} alt={item.name} /><figcaption>{item.name}</figcaption><button type="button" aria-label={t('Bewijs verwijderen: {name}', { name: item.name })} onClick={() => onChange(evidence.filter(value => value.id !== item.id))}><X size={15} /></button></figure>)}</div>{evidence.length < 3 && <div className="demo-evidence-actions"><Button variant="secondary" type="button" disabled={loading} onClick={() => onChange([...evidence, sampleEvidence()])}>{t('Voorbeeldbewijs gebruiken')}</Button><label className="demo-file-picker">{loading ? t('Afbeelding lezen…') : t('Voorbeeldfoto kiezen')}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={loading} onChange={event => { void addFile(event.target.files?.[0]); event.currentTarget.value = ''; }} /></label></div>}{error && <Note error>{error}</Note>}</div>;
}
function InspectionForm({ weld, state, repairView, onDirty, onBack, onRepair, onSave }: { weld: DemoWeld; state: DemoState; repairView: boolean; onDirty: (dirty: boolean) => void; onBack: () => void; onRepair: () => void; onSave: (weld: DemoWeld, next: boolean, action: 'inspection' | 'repair' | 'reinspection') => boolean }) {
  const reinspection = Boolean(weld.repair);
  const [answers, setAnswers] = useState<DemoAnswers>(() => structuredClone(reinspection ? weld.reinspection || blankAnswers() : weld.answers));
  const [active, setActive] = useState<DemoCheckId>('identification');
  const [repair, setRepair] = useState(''); const [repairEvidence, setRepairEvidence] = useState<DemoEvidence[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const complete = answersComplete(answers);
  const originalDeviation = !weld.repair && answersComplete(weld.answers) && weldOutcome(weld) === 'not_conform';
  const failedReinspection = Boolean(weld.repair && weld.reinspection && answersComplete(weld.reinspection) && weldOutcome(weld) === 'not_conform');
  const needsRepair = originalDeviation || failedReinspection;
  const current = answers[active];
  function patch(changes: Partial<DemoAnswers[DemoCheckId]>) { setAnswers(previous => ({ ...previous, [active]: { ...previous[active], ...changes } })); onDirty(true); }
  const updated = reinspection ? { ...weld, reinspection: answers } : { ...weld, answers };
  const destination = afterInspection(state, updated);
  function save(next: boolean) {
    if (uploading) return;
    if (next && !complete) { setError(t('Beoordeel alle controlepunten. Een afwijking vraagt een toelichting en bewijs; N.v.t. vraagt een reden.')); return; }
    if (onSave(updated, next, reinspection ? 'reinspection' : 'inspection')) setError('');
  }
  function saveRepair(event: FormEvent) {
    event.preventDefault();
    if (!repair.trim() || !repairEvidence.length) { setError(t('Beschrijf het herstel en voeg ten minste één bewijsbestand toe.')); return; }
    if (weld.previousRounds.length >= 20) { setError(t('Dit voorbeeld heeft het maximum aantal herstelrondes bereikt. Begin opnieuw om verder te oefenen.')); return; }
    onSave({ ...weld, repair: { description: repair.trim(), evidence: repairEvidence, at: new Date().toISOString() }, previousRounds: weld.repair ? [...weld.previousRounds, { repair: weld.repair, reinspection: weld.reinspection }] : weld.previousRounds, reinspection: blankAnswers() }, false, 'repair');
  }
  return <div className="demo-inspection"><Button variant="ghost" onClick={onBack}><ArrowLeft size={16} />{t('Terug naar de laslijst')}</Button><div className="demo-work-heading"><div><p className="demo-kicker">{state.project.name} · {state.project.number}</p><h2>{repairView ? t('Herstel vastleggen') : reinspection ? t('Herinspectie') : t('Las controleren')} · {weld.number}</h2><p>{weld.location || '—'} · {weld.basis.drawing}</p></div><Status weld={weld} /></div><div className="demo-inherited"><strong>{t('Visuele controle · demotemplate v1')}</strong><span>{[weld.basis.executionClass, weld.basis.wps, weld.basis.material, weld.basis.welder].filter(Boolean).join(' · ')}</span></div>{error && <Note error>{error}</Note>}
    {(repairView || needsRepair || reinspection) && <details className="demo-history-card" open={repairView || needsRepair}><summary>{t('Oorspronkelijke bevinding en herstelhistorie')}</summary>{CHECK_IDS.filter(id => weld.answers[id].result === 'not_conform').map(id => <div key={id}><strong>{checkTitle(id)}</strong><p>{weld.answers[id].note}</p><div className="demo-evidence-grid">{weld.answers[id].evidence.map(item => <figure key={item.id}><img src={item.data} alt={item.name} /><figcaption>{item.name}</figcaption></figure>)}</div></div>)}{weld.previousRounds.map((round, index) => <div key={round.repair.at}><strong>{t('Herstelronde {number}', { number: index + 1 })}</strong><p>{round.repair.description}</p></div>)}{weld.repair && <div><strong>{t('Herstel vastgelegd')}</strong><p>{weld.repair.description}</p><small>{new Date(weld.repair.at).toLocaleString(getLocale())}</small></div>}{failedReinspection && <Note error>{t('De herinspectie bevat nog een afwijking. Leg een nieuwe herstelronde vast.')}</Note>}</details>}
    {repairView ? <Card className="demo-card"><form onSubmit={saveRepair}><h3>{t('Wat is er hersteld?')}</h3><Field label={t('Omschrijving herstel')}><textarea required maxLength={4000} value={repair} onChange={event => { setRepair(event.target.value); onDirty(true); }} rows={4} /></Field><EvidencePicker label={t('Bewijs van het herstel')} evidence={repairEvidence} onBusy={busy => { setUploading(busy); if (busy) onDirty(true); }} onChange={items => { setRepairEvidence(items); onDirty(true); }} /><Note>{t('Herstel maakt de las nog niet conform. Na het opslaan volgt een afzonderlijke herinspectie.')}</Note><div className="demo-form-actions"><Button type="submit" disabled={uploading}>{t('Herstel opslaan en herinspecteren')}<ArrowRight size={17} /></Button></div></form></Card> : needsRepair ? <Card className="demo-card"><h3>{t('Deze las vraagt opvolging.')}</h3><p>{t('De vastgelegde bevinding blijft behouden. Beschrijf eerst het herstel en voeg bewijs toe; beoordeel de las daarna opnieuw.')}</p><Button onClick={onRepair}>{t('Herstel vastleggen')}<ArrowRight size={17} /></Button></Card> : <><div className="demo-inspection-grid"><aside className="demo-check-nav" aria-label={t('Controlepunten')}>{CHECK_IDS.map((id, index) => <button key={id} type="button" aria-current={active === id ? 'step' : undefined} onClick={() => setActive(id)}><span className={answerComplete(answers[id], id) ? 'complete' : ''}>{answerComplete(answers[id], id) ? <Check size={16} /> : index + 1}</span><b>{checkTitle(id)}</b></button>)}<p>{t('{done} van {total} controlepunten ingevuld', { done: CHECK_IDS.filter(id => answerComplete(answers[id], id)).length, total: CHECK_IDS.length })}</p></aside><Card className="demo-card demo-control"><span className="demo-kicker">{t('Controlepunt {number} van 3', { number: CHECK_IDS.indexOf(active) + 1 })}</span><h3>{checkTitle(active)}</h3><p>{active === 'identification' ? t('Controleer of lasnummer, locatie en tekening overeenkomen met het werkstuk.') : active === 'surface' ? t('Beoordeel het zichtbare lasoppervlak aan de hand van de gekozen projectafspraken.') : t('Controleer de relevante afmetingen aan de hand van de projecttekening. Gebruik N.v.t. alleen met een reden.')}</p><fieldset className="demo-result-options"><legend>{t('Beoordeling')}</legend>{(['conform', 'not_conform', ...(active === 'dimensions' ? ['not_applicable'] : [])] as const).map(result => <label key={result} className={current.result === result ? `selected ${result}` : ''}><input type="radio" name={`result-${active}`} value={result} checked={current.result === result} onChange={() => patch({ result: result as DemoAnswers[DemoCheckId]['result'] })} />{result === 'conform' ? t('Conform') : result === 'not_conform' ? t('Afwijking') : t('N.v.t.')}</label>)}</fieldset><Field label={current.result === 'not_applicable' ? t('Reden niet van toepassing') : t('Toelichting')}><textarea value={current.note} maxLength={4000} rows={3} onChange={event => patch({ note: event.target.value })} /></Field><EvidencePicker label={t('Foto bij dit controlepunt')} evidence={current.evidence} onBusy={busy => { setUploading(busy); if (busy) onDirty(true); }} onChange={evidence => patch({ evidence })} />{current.result === 'not_conform' && !answerComplete(current, active) && <Note>{t('Voeg een toelichting en bewijs toe bij deze afwijking.')}</Note>}<div className="demo-control-next"><Button variant="secondary" disabled={active === 'identification'} onClick={() => setActive(CHECK_IDS[CHECK_IDS.indexOf(active) - 1])}>{t('Vorig controlepunt')}</Button><Button variant="secondary" disabled={active === 'dimensions'} onClick={() => setActive(CHECK_IDS[CHECK_IDS.indexOf(active) + 1])}>{t('Volgend controlepunt')}<ChevronRight size={16} /></Button></div></Card></div><div className="demo-inspection-actions"><span>{complete ? t('Alle controlepunten ingevuld') : t('Je kunt tussentijds opslaan.')}</span><div><Button variant="secondary" disabled={uploading} onClick={() => save(false)}>{t('Tussentijds opslaan')}</Button><Button disabled={!complete || uploading} onClick={() => save(true)}>{destination.page === 'inspection' ? t('Opslaan en volgende las')
      : destination.page === 'deviations' ? t('Opslaan en naar afwijkingen')
      : t('Opslaan en naar rapportage')}<ArrowRight size={17} /></Button></div></div></>}
  </div>;
}
function ReportPanel({ state, onWeld, onBasis, onNew, onAcknowledge, onReview, onRelease }: { state: DemoState; onWeld: (id: string) => void; onBasis: () => void; onNew: () => void; onAcknowledge: (key: typeof ACKNOWLEDGMENTS[number], checked: boolean) => void; onReview: () => void; onRelease: () => void }) {
  const reviewed = state.review?.revision === state.revision && canReviewDemo(state);
  const released = state.release?.revision === state.revision && canReleaseDemo(state);
  const incomplete = state.welds.filter(item => weldOutcome(item) !== 'conform');
  const basisMissing = !state.project.number.trim() || !state.project.name.trim() || !state.project.client.trim() || !state.project.executionClass || !state.project.template || !state.project.drawing.trim();
  function print() {
    const title = document.title;
    const safe = (value: string) => value.replace(/[^\p{L}\p{N}\-_.]+/gu, '-').replace(/^-|-$/g, '') || 'demo';
    document.title = `DEMO-${safe(state.project.name)}-${safe(state.project.client)}-${new Date().toLocaleDateString('sv-SE')}`;
    const restore = () => { document.title = title; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
  }
  return <><div className="demo-work-heading"><div><h2>{t('Rapportage')}</h2><p>{t('Van open punten naar een beoordeeld demorapport.')}</p></div><span className={`demo-status ${released ? 'demo-status-conform' : 'demo-status-uninspected'}`}>{released ? t('Demovrijgave') : reviewed ? t('Demo beoordeeld') : t('Concept')}</span></div><div className="demo-report-grid"><div className="demo-report-controls"><Card className="demo-card"><h3>{t('Wat staat nog open?')}</h3>{basisMissing && <div className="demo-open-item"><span>{t('Project of uitgangspunten aanvullen')}</span><Button variant="secondary" onClick={onBasis}>{t('Aanvullen')}</Button></div>}{!state.welds.length && <div className="demo-open-item"><span>{t('Er zijn nog geen lassen geregistreerd.')}</span><Button variant="secondary" onClick={onNew}>{t('Las toevoegen')}</Button></div>}{incomplete.map(weld => <div className="demo-open-item" key={weld.id}><div><strong>{weld.number}</strong><Status weld={weld} /></div><Button variant="secondary" onClick={() => onWeld(weld.id)}>{t('Openen')}<ChevronRight size={15} /></Button></div>)}{demoSourceReady(state) && <div className="demo-complete"><Check size={20} /><span>{t('Alle lassen zijn beoordeeld en de open bevindingen zijn afgehandeld.')}</span></div>}</Card><Card className="demo-card"><h3>{t('Dossier controleren')}</h3><p>{t('Bevestig elk onderdeel voor deze bronversie.')}</p>{ACKNOWLEDGMENTS.map(key => <label className="demo-check-label" key={key}><input type="checkbox" checked={state.acknowledgments[key]} onChange={event => onAcknowledge(key, event.target.checked)} /><span>{key === 'scope' ? t('Project, tekening en uitgangspunten gecontroleerd') : key === 'evidence' ? t('Inspectieresultaten en bewijs gecontroleerd') : t('Afwijkingen, herstel en herinspecties gecontroleerd')}</span></label>)}</Card><Card className="demo-card"><h3>{t('Beoordelen en vrijgeven')}</h3>{(state.review && !reviewed || state.release && !released) && <Note>{t('De brongegevens zijn gewijzigd. Controleer het dossier opnieuw en leg een nieuwe demobeoordeling vast.')}</Note>}<p>{t('De beoordeling en vrijgave horen bij bronversie {revision}.', { revision: state.revision })}</p><div className="demo-review-steps"><div><span className={reviewed ? 'done' : ''}>{reviewed ? <Check size={16} /> : '1'}</span><div><strong>{t('Demobeoordeling')}</strong><p>{t('Leg vast dat je het complete voorbeeld hebt gecontroleerd.')}</p></div></div><Button variant={reviewed ? 'secondary' : 'primary'} disabled={!canReviewDemo(state) || reviewed} onClick={onReview}>{reviewed ? t('Demo beoordeeld') : t('Demobeoordeling vastleggen')}</Button><div><span className={released ? 'done' : ''}>{released ? <Check size={16} /> : '2'}</span><div><strong>{t('Afzonderlijke demovrijgave')}</strong><p>{t('Bevestig de vrijgave bewust in de volgende stap.')}</p></div></div><Button disabled={!canReleaseDemo(state) || released} onClick={onRelease}>{released ? t('Demovrijgave vastgelegd') : t('Demovrijgave voorbereiden')}</Button></div><Note>{t('Dit is een simulatie. Alleen in je eigen bedrijfsomgeving kan een bevoegde gebruiker een officieel projectrapport vrijgeven.')}</Note></Card><details className="demo-history-card"><summary>{t('Historie van dit voorbeeld')}</summary>{state.history.length ? <ol>{state.history.slice().reverse().map(item => <li key={item.id}><strong>{({ project: t('Project opgeslagen'), basis: t('Uitgangspunten opgeslagen'), weld: t('Las geregistreerd'), inspection: t('Inspectie opgeslagen'), repair: t('Herstel vastgelegd'), reinspection: t('Herinspectie opgeslagen'), review: t('Demobeoordeling vastgelegd'), release: t('Demovrijgave vastgelegd') })[item.action]}{item.weld ? ` · ${item.weld}` : ''}</strong><small>{t('Bronversie {revision}', { revision: item.revision })} · {new Date(item.at).toLocaleString(getLocale())}</small></li>)}</ol> : <p>{t('Nog geen wijzigingen in dit voorbeeld.')}</p>}</details></div><div className="demo-report-preview"><div className="demo-preview-toolbar"><strong><FileCheck2 size={18} />{t('Rapportvoorbeeld')}</strong><Button variant="secondary" onClick={print}>{t('Afdrukken / opslaan als PDF')}</Button></div><article id="demo-print-report" className="demo-report-paper"><div className="demo-print-repeat" aria-hidden="true">DEMO</div><div className="demo-print-watermark">DEMO · {t('Geen officiële status')}</div><div className="demo-report-brand">WeldInspectPro <span>DEMO</span></div><p className="demo-kicker">{released ? t('Gesimuleerde vrijgave') : t('Conceptrapport')}</p><h2>{t('Las- en inspectierapport')}</h2><h3>{state.project.name || t('Nieuw project')}</h3><dl><dt>{t('Projectnummer')}</dt><dd>{state.project.number || '—'}</dd><dt>{t('Opdrachtgever')}</dt><dd>{state.project.client || '—'}</dd><dt>{t('Uitvoeringsklasse')}</dt><dd>{state.project.executionClass || '—'}</dd><dt>{t('Tekening en revisie')}</dt><dd>{state.project.drawing || '—'}</dd><dt>{t('Inspectietemplate')}</dt><dd>{state.project.template ? t('Visuele controle · demotemplate v1') : '—'}</dd><dt>{t('Bronversie')}</dt><dd>{state.revision}</dd></dl><div className="demo-report-total"><strong>{state.welds.filter(weld => weldOutcome(weld) === 'conform').length}/{state.welds.length}</strong><span>{t('lassen conform')}</span></div><table><thead><tr><th>{t('Las')}</th><th>{t('Locatie')}</th><th>{t('Status')}</th></tr></thead><tbody>{state.welds.map(weld => <tr key={weld.id}><td>{weld.number}</td><td>{weld.location || '—'}</td><td>{outcomeLabel(weldOutcome(weld))}</td></tr>)}</tbody></table><h3>{t('Inspectieresultaten')}</h3>{state.welds.map(weld => <section key={weld.id} className="demo-report-weld"><h4>{weld.number}{weld.location && ` · ${weld.location}`}</h4>
        <p className="demo-report-basis">
          <strong>{t('Tekening en revisie')}:</strong> {weld.basis.drawing || '—'} · {weld.basis.executionClass || '—'}<br />
          <strong>{t('WPS')}:</strong> {weld.basis.wps || '—'} · <strong>{t('Materiaal')}:</strong> {weld.basis.material || '—'} · <strong>{t('Lasser')}:</strong> {weld.basis.welder || '—'}
        </p>
        {CHECK_IDS.map(id => <p key={id}><strong>{checkTitle(id)}:</strong> {weld.answers[id].result === 'conform' ? t('Conform') : weld.answers[id].result === 'not_conform' ? t('Afwijking') : weld.answers[id].result === 'not_applicable' ? t('N.v.t.') : t('Te controleren')}{weld.answers[id].note ? ` — ${weld.answers[id].note}` : ''}{weld.answers[id].evidence.length > 0 && <span className="demo-report-evidence">{weld.answers[id].evidence.map(item => <img src={item.data} alt={item.name} key={item.id} />)}</span>}</p>)}{weld.previousRounds.map((round, index) => <section key={round.repair.at}><p><strong>{t('Herstelronde {number}', { number: index + 1 })}:</strong> {round.repair.description}</p><span className="demo-report-evidence">{round.repair.evidence.map(item => <img src={item.data} alt={item.name} key={item.id} />)}</span>{round.reinspection && CHECK_IDS.map(id => <p key={id}><strong>{t('Herinspectie')} · {checkTitle(id)}:</strong> {round.reinspection![id].result === 'conform' ? t('Conform') : round.reinspection![id].result === 'not_conform' ? t('Afwijking') : round.reinspection![id].result === 'not_applicable' ? t('N.v.t.') : t('Te controleren')}{round.reinspection![id].note ? ` — ${round.reinspection![id].note}` : ''}<span className="demo-report-evidence">{round.reinspection![id].evidence.map(item => <img src={item.data} alt={item.name} key={item.id} />)}</span></p>)}</section>)}{weld.repair && <><p><strong>{t('Herstel')}:</strong> {weld.repair.description}</p><p><strong>{t('Herinspectie')}:</strong> {outcomeLabel(weldOutcome(weld))}</p>{weld.reinspection && CHECK_IDS.map(id => <p key={`reinspection-${id}`}><strong>{checkTitle(id)}:</strong> {weld.reinspection![id].result === 'conform' ? t('Conform') : weld.reinspection![id].result === 'not_conform' ? t('Afwijking') : weld.reinspection![id].result === 'not_applicable' ? t('N.v.t.') : t('Te controleren')}{weld.reinspection![id].note ? ` — ${weld.reinspection![id].note}` : ''}<span className="demo-report-evidence">{weld.reinspection![id].evidence.map(item => <img src={item.data} alt={item.name} key={item.id} />)}</span></p>)}<span className="demo-report-evidence">{weld.repair.evidence.map(item => <img src={item.data} alt={item.name} key={item.id} />)}</span></>}</section>)}<div className="demo-report-signoff"><p><strong>{t('Demobeoordeling')}:</strong> {reviewed ? t('Vastgelegd') : t('Nog niet vastgelegd')}</p><p><strong>{t('Demovrijgave')}:</strong> {released ? t('Vastgelegd') : t('Nog niet vastgelegd')}</p></div><p className="demo-report-warning">{t('DEMO — fictief voorbeeld, zonder officiële status. Dit rapport is uitsluitend bedoeld om het werkproces uit te proberen.')}</p></article><p className="demo-print-help">{t('Kies Opslaan als PDF in het afdrukvenster. Elk rapport blijft zichtbaar gemarkeerd als DEMO.')}</p></div></div></>;
}
