import { t, useLanguage } from '@/i18n';
import { builtinTemplateText } from '@/utils/builtinTemplatePresentation';
import { useAccess } from '@/hooks/useAccess';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { createProject, getProject, updateProject } from '@/api/projects';
import { getNormProfiles, getProjectNormSelection, getNormSystems, setProjectNormSelection } from '@/api/norms';
import { useInspectionTemplates, useMaterials, useWeldCoordinators, useWelders, useWps } from '@/hooks/useSettings';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/confirm-dialog/ConfirmDialog';
import { ProjectSourceLinksModal } from '@/features/ce-dossier/ProjectSourceLinksModal';
import type { ProjectSourceKind } from '@/api/projectSources';
import { MobilePageScaffold } from './MobilePageScaffold';
import { DetailList, Message, ResourceState } from './WorkflowUI';
import { ProjectFlowNavigation } from './ProjectFlowNavigation';
import { projectBasis } from './projectNormDefaults';
import { projectSetupStep } from './projectFlowModel';
import { dispatchAppRefresh } from './mobile-utils';
import { invalidateProjectWorkflow } from './workflowCache';
import type { ProjectFormValues } from '@/types/forms';

const initial = (): ProjectFormValues => ({
  projectnummer: '', name: '', client_name: '', execution_class: '', status: 'concept',
  start_date: '', end_date: '', inspection_template_id: '', norm_system_id: '', norm_profile_id: '',
  iso3834_level: '', iso5817_level: '', acceptance_class: '', coordinator_id: '', default_wps_id: '', default_material_id: '', default_welder_id: '',
});
const label = (item: Record<string, unknown>, template = false) =>
  [item.code, template ? builtinTemplateText(item, 'name', String(item.name || item.title || item.full_name || '')) : item.name || item.title || item.full_name, item.version ? `v${item.version}` : ''].filter(Boolean).join(' · ') || String(item.id);

export function MobileProjectCreatePage() {
  const { projectId = '' } = useParams();
  return <ProjectForm key={projectId || 'new'} projectId={projectId} />;
}
function ProjectForm({ projectId }: { projectId: string }) {
  useLanguage();
  const writable = useAccess('projects.write');
  const edit = Boolean(projectId);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const step = projectSetupStep(params.get('step'));
  const qc = useQueryClient();
  const [entered, setForm] = useState(initial);
  const [auto, setAuto] = useState({ system: !edit, profile: !edit, template: !edit });
  const basisChanged = useRef(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState(projectId);
  const [sourceKind, setSourceKind] = useState<ProjectSourceKind | null>(null);
  const savedRef = useRef(projectId);
  const initialized = useRef(false);
  const saveLock = useRef(false);
  const requestId = useRef(crypto.randomUUID());
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirtyRef.current && currentLocation.pathname !== nextLocation.pathname);
  const templates = useInspectionTemplates(step === 1);
  const wps = useWps(step === 1);
  const materials = useMaterials(step === 1);
  const welders = useWelders(step === 1);
  const coordinators = useWeldCoordinators(step === 1);
  const norms = useQuery({
    queryKey: ['project-form', 'norm-options'],
    queryFn: async () => { const [systems, profiles] = await Promise.all([getNormSystems(), getNormProfiles({ active: true })]); return { systems, profiles }; },
    enabled: step === 1,
  });
  const project = useQuery({ queryKey: ['project', projectId], queryFn: () => getProject(projectId), enabled: edit, refetchOnWindowFocus: false });
  const selection = useQuery({ queryKey: ['project', projectId, 'norm-selection'], queryFn: () => getProjectNormSelection(projectId), enabled: edit, refetchOnWindowFocus: false });
  useEffect(() => {
    if (!project.data || initialized.current || selection.isPending || selection.isError) return;
    initialized.current = true;
    const p = project.data;
    setForm({
      ...initial(), projectnummer: String(p.projectnummer || p.code || ''), name: p.name || '', client_name: p.client_name || '',
      execution_class: String(p.execution_class || ''), status: p.status || 'concept',
      start_date: String(p.start_date || '').slice(0, 10), end_date: String(p.end_date || '').slice(0, 10),
      inspection_template_id: String(p.inspection_template_id || p.default_template_id || ''),
      norm_system_id: String(selection.data?.norm_system_id || p.norm_system_id || ''),
      norm_profile_id: String(selection.data?.norm_profile_id || p.norm_profile_id || ''),
      iso3834_level: String(selection.data?.iso3834_level || p.iso3834_level || ''),
      iso5817_level: String(selection.data?.iso5817_level || ''),
      acceptance_class: String(p.acceptance_class || ''),
      coordinator_id: String(p.coordinator_id || ''),
      default_wps_id: String(p.default_wps_id || p.wps_id || ''),
      default_material_id: String(p.default_material_id || p.material_id || ''),
      default_welder_id: String(p.default_welder_id || p.welder_id || ''),
    });
  }, [project.data, selection.data, selection.isPending, selection.isError]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const options = (templates.data?.items || []) as Array<Record<string, unknown>>;
  const { form, systems, profiles, system, available, suggested } = projectBasis(
    entered, auto, norms.data, options, templates.data?.degraded === true || templates.isError || norms.isError,
  );
  function changeBasis(key: 'norm_system_id' | 'execution_class' | 'norm_profile_id' | 'inspection_template_id', value: string) {
    const byProfile = key === 'norm_profile_id';
    const bySystem = key === 'norm_system_id';
    const byClass = key === 'execution_class';
    const byTemplate = key === 'inspection_template_id';
    const template = byTemplate ? available.find(row => row.id === value) : null;
    const profile = byProfile ? profiles.find(row => row.id === value) :
      byTemplate ? profiles.find(row => row.id === template?.norm_profile_id) : undefined;
    dirtyRef.current = true;
    basisChanged.current = true;
    setDirty(true);
    if (byTemplate && (!profile || profile.id === form.norm_profile_id)) {
      setForm({ ...form, inspection_template_id: value });
      setAuto({ system: false, profile: false, template: false });
      return;
    }
    const currentProfile = profiles.find(row => row.id === form.norm_profile_id);
    const keep = byClass && currentProfile && (!currentProfile.exc_class || currentProfile.exc_class === value);
    if (keep && !auto.profile) {
      setForm({ ...entered, execution_class: value });
      return;
    }
    setForm({ ...form,
      execution_class: byClass ? value : profile?.exc_class || form.execution_class,
      norm_system_id: bySystem ? value : profile?.norm_system_id || form.norm_system_id,
      norm_profile_id: profile?.id || '', inspection_template_id: byTemplate ? value : '',
      iso3834_level: profile?.iso3834_level || '', iso5817_level: profile?.iso5817_level || '',
    });
    setAuto({ system: byClass && auto.system, profile: bySystem || (byClass && (auto.profile || Boolean(currentProfile))),
      template: !byTemplate });
  }
  function patch<K extends keyof ProjectFormValues>(key: K, value: ProjectFormValues[K]) {
    if (key === 'execution_class' || key === 'norm_system_id' || key === 'norm_profile_id' || key === 'inspection_template_id') {
      changeBasis(key, String(value || ''));
      return;
    }
    dirtyRef.current = true;
    setDirty(true);
    setForm(current => ({ ...current, [key]: value }));
  }
  const basicValid = Boolean(form.name.trim() && form.projectnummer.trim() && form.client_name.trim());
  const datesValid = !form.end_date || !form.start_date || form.end_date >= form.start_date;
  const backTo = savedId ? `/projecten/${savedId}/overzicht` : '/projecten';
  const chosenTemplate = options.find(row => String(row.id) === form.inspection_template_id);
  const formReady = !edit || (Boolean(project.data) && !selection.isPending && !selection.isError);
  const pick = (key: keyof ProjectFormValues, title: string, rows: Array<Record<string, unknown>>, placeholder: string) => {
    const current = String(form[key] || '');
    const known = rows.some(row => String(row.id) === current);
    return <label className="wi-field">{title}<select value={current} onChange={event => patch(key, event.target.value)}>
      <option value="">{placeholder}</option>
      {current && !known ? <option value={current}>{t('Huidige keuze · {value0}', { value0: current })}</option> : null}
      {rows.map(row => <option key={String(row.id)} value={String(row.id)}>{label(row, key === 'inspection_template_id')}</option>)}
    </select></label>;
  };
  function changeStep(next: 0 | 1) {
    if (saving) return;
    if (next === 1 && (!basicValid || !datesValid)) {
      setError(!basicValid ? t('Vul projectnummer, projectnaam en opdrachtgever in.') : t('De einddatum ligt vóór de startdatum.'));
      return;
    }
    setError(null);
    const nextParams = new URLSearchParams(params);
    nextParams.set('step', next === 1 ? 'uitgangspunten' : 'project');
    setParams(nextParams, { replace: true });
  }
  async function save() {
    if (!writable || saveLock.current || !formReady) return;
    if (!basicValid || !datesValid || !form.execution_class) {
      setError(!basicValid ? t('Vul projectnummer, projectnaam en opdrachtgever in.') : !datesValid ? t('De einddatum ligt vóór de startdatum.') : t('Kies de uitvoeringsklasse voor dit project.'));
      if (!basicValid || !datesValid) { const nextParams = new URLSearchParams(params); nextParams.set('step', 'project'); setParams(nextParams, { replace: true }); }
      return;
    }
    saveLock.current = true;
    setSaving(true);
    setError(null);
    try {
      const coordinator = (coordinators.data?.items || []).find(row => String(row.id) === form.coordinator_id);
      // Preserve the saved name when the current master-data list is unavailable.
      const coordinatorName = coordinator ? String(coordinator.name || coordinator.full_name || '') : form.coordinator_id && form.coordinator_id === project.data?.coordinator_id ? String(project.data?.coordinator_name || '') : '';
      const payload = { ...form, coordinator_name: coordinatorName };
      const result = savedRef.current ? await updateProject(savedRef.current, payload) : await createProject(payload, requestId.current);
      const id = String(result.id || savedRef.current || '');
      if (!id) throw new Error(t('De server gaf geen project-ID terug. Controleer het projectoverzicht voordat je verdergaat.'));
      savedRef.current = id;
      setSavedId(id);
      if ((!edit && form.norm_profile_id) || (edit && basisChanged.current && (form.norm_profile_id || selection.data?.norm_profile_id))) await setProjectNormSelection(id, {
        ...(edit && selection.data?.revision ? { expected_revision: selection.data.revision } : {}),
        norm_system_id: form.norm_system_id || null, norm_profile_id: form.norm_profile_id || null,
        exc_class: form.execution_class, iso3834_level: form.iso3834_level || undefined, iso5817_level: form.iso5817_level || undefined,
      });
      await qc.invalidateQueries({ queryKey: ['projects'] });
      await invalidateProjectWorkflow(qc, id);
      dispatchAppRefresh({ scope: 'projects', projectId: id });
      dirtyRef.current = false;
      setDirty(false);
      navigate(`/projecten/${id}/lassen`, { replace: true });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : t('Project opslaan mislukt. Je invoer blijft behouden.'));
    } finally { saveLock.current = false; setSaving(false); }
  }
  return <MobilePageScaffold
    title={step === 1 ? t('Uitgangspunten') : edit ? t('Projectgegevens wijzigen') : t('Nieuw project')}
    subtitle={step === 1 ? t('Kies de controlebasis één keer. Nieuwe lassen nemen de gekozen waarden over.') : t('Begin met projectnummer, projectnaam en opdrachtgever.')}
    backTo={backTo}
  >
    <ProjectFlowNavigation projectId={savedId || undefined} active={step === 1 ? 'uitgangspunten' : 'overzicht'} writable={writable} onSetupStep={changeStep} busy={saving} />
    <ResourceState loading={edit && (project.isPending || selection.isPending)} error={project.error || selection.error} onRetry={() => { void project.refetch(); void selection.refetch(); }} />
    {error ? <Message tone="error">{error}</Message> : null}
    {savedId && !edit && error ? <Message tone="warning">{t('Het project is al opgeslagen. Opnieuw proberen werkt ditzelfde project bij en rondt de normkoppeling af.')}</Message> : null}
    {!writable ? <Message>{t('Je bekijkt deze projectgegevens alleen-lezen.')}</Message> : null}
    {!project.isError && formReady ? <div className="wi-project-setup">
      <Card className="wi-panel"><form onSubmit={event => { event.preventDefault(); if (step === 1) void save(); else changeStep(1); }}>
        <fieldset disabled={saving || !writable}>
          {step === 0 ? <>
            <h2>{t('Projectgegevens')}</h2>
            <div className="wi-form-grid">
              <label className="wi-field">{t('Projectnummer')}<Input value={form.projectnummer} onChange={event => patch('projectnummer', event.target.value)} required autoComplete="off" /></label>
              <label className="wi-field">{t('Opdrachtgever')}<Input value={form.client_name} onChange={event => patch('client_name', event.target.value)} required autoComplete="off" /></label>
              <label className="wi-field wi-span-full">{t('Projectnaam')}<Input value={form.name} onChange={event => patch('name', event.target.value)} required /></label>
            </div>
            <details className="wi-project-setup-details"><summary>{t('Planning en aanvullende gegevens')}</summary><div className="wi-form-grid">
              <label className="wi-field">{t('Startdatum')}<Input type="date" value={form.start_date} onChange={event => patch('start_date', event.target.value)} /></label>
              <label className="wi-field">{t('Einddatum')}<Input type="date" value={form.end_date} min={form.start_date || undefined} onChange={event => patch('end_date', event.target.value)} /></label>
            </div></details>
          </> : <div className="wi-stack">
            <h2>{t('Controlebasis')}</h2>
            <ResourceState loading={norms.isPending} error={norms.error} onRetry={() => void norms.refetch()} />
            {[templates, wps, materials, welders, coordinators].some(query => query.isError) ? <Message tone="warning">{t('Niet alle stamgegevens zijn geladen. Controleer de ontbrekende keuzelijst voordat je die koppeling wijzigt.')}</Message> : null}
            <div className="wi-form-grid">
              <label className="wi-field">{t('Uitvoeringsklasse')}<select value={form.execution_class} onChange={event => patch('execution_class', event.target.value)} required><option value="">{t('Expliciet selecteren')}</option>{['EXC1', 'EXC2', 'EXC3', 'EXC4'].map(value => <option key={value}>{value}</option>)}</select></label>
              {pick('norm_system_id', t('Normsysteem'), systems, t('Later kiezen'))}
              {pick('norm_profile_id', t('Normprofiel'), profiles, t('Later kiezen'))}
              {pick('inspection_template_id', t('Inspectietemplate'), available, t('Nog niet gekoppeld'))}
            </div>
            {suggested ? <Message>{t('Vooraf ingevuld op basis van de actieve normprofielen. Controleer vóór opslaan de gekozen norm, editie, klasse en projecteisen.')}</Message> : null}
            {system?.code === 'EN_ISO' ? <p className="wi-project-setup-note">{t('EN 1090-2 geldt voor staal. Controleer bij aluminium EN 1090-3 en ISO 10042 en kies een passend eigen sjabloon.')}</p> : null}
            {system && !form.norm_profile_id && form.execution_class && !profiles.length ? <Message>{t('Geen actief profiel voor dit stelsel. Controleer de bedrijfsinstellingen.')}</Message> : null}
            {chosenTemplate && Number(chosenTemplate.item_count) > 0 ? <p className="wi-project-setup-note">{t('{count} controlepunten in dit sjabloon', { count: Number(chosenTemplate.item_count) })}</p> : null}
            <label className="wi-field">{t('Aanvaardingsniveau')}
              <Input aria-label={t('Aanvaardingsniveau')} maxLength={10} value={form.acceptance_class || ''} placeholder={form.iso5817_level || ''}
                onChange={event => patch('acceptance_class', event.target.value)} />
              <small>{form.iso5817_level ? t('Uit de opgeslagen normkeuze als je dit leeg laat.') : t('Vereist voor vrijgave wanneer het normprofiel geen niveau bevat.')}</small>
            </label>
            <DetailList items={[[t('Template'), chosenTemplate ? label(chosenTemplate, true) : form.inspection_template_id ? t('Template gekoppeld') : t('Nog niet gekoppeld')], ['ISO 3834', form.iso3834_level], ['ISO 5817', form.iso5817_level]]} />
            {!form.inspection_template_id ? <Message>{t('Een inspectie kan pas starten zodra de juiste template is gekoppeld. Je project wordt als concept vastgelegd.')}</Message> : null}
            <details className="wi-project-setup-details" open><summary>{t('Uitvoering en standaardwaarden')}</summary><div className="wi-form-grid">
              {pick('coordinator_id', t('Lascoördinator'), coordinators.data?.items || [], t('Later kiezen'))}
              {pick('default_wps_id', t('Standaard WPS'), wps.data?.items || [], t('Geen standaard WPS'))}
              {pick('default_material_id', t('Standaard materiaal'), materials.data?.items || [], t('Geen standaard materiaal'))}
              {pick('default_welder_id', t('Standaard lasser'), welders.data?.items || [], t('Geen standaard lasser'))}
            </div><p className="wi-project-setup-note">{t('Nieuwe lassen nemen deze waarden over. Per las blijven ze controleerbaar en aanpasbaar.')}</p></details>
          </div>}
        </fieldset>
        <div className="wi-project-setup-actions"><span className="wi-project-setup-state">{saving ? t('Opslaan…') : savedId ? dirty ? t('Niet-opgeslagen wijzigingen') : t('Opgeslagen projectgegevens') : t('Nieuwe invoer · nog niet aangemaakt')}</span><div className="wi-actions">
          {step === 1 ? <Button type="button" variant="secondary" disabled={saving} onClick={() => changeStep(0)}>{t('Terug naar project')}</Button> : <Button type="button" variant="ghost" disabled={saving} onClick={() => navigate(backTo)}>{t('Annuleren')}</Button>}
          <Button type="submit" disabled={saving || !writable || !formReady || (step === 1 && (norms.isPending || templates.isPending))}>{saving ? t('Opslaan…') : step === 1 ? savedId && !edit ? t('Opslaan afronden') : t('Opslaan en naar lassen') : t('Verder naar uitgangspunten')}</Button>
        </div></div>
      </form></Card>
      <aside className="wi-project-setup-side">
        <Card className="wi-panel"><h2>{step === 1 ? t('Dit project') : t('Dit is de volgende stap')}</h2>{step === 1 ? <DetailList items={[[t('Projectnummer'), form.projectnummer], [t('Projectnaam'), form.name], [t('Opdrachtgever'), form.client_name]]} /> : <p className="wi-project-setup-note">{t('Leg daarna vast waarop je gaat controleren: de gekozen controlebasis, uitvoering en projectdocumenten.')}</p>}
          <div className="wi-project-setup-details"><DetailList items={[[t('Hierna'), step === 1 ? t('Lassen registreren en controleren') : t('Uitgangspunten')], [t('Afronden'), t('Rapportage')]]} /></div>
        </Card>
        {step === 1 ? <Card className="wi-panel"><h2>{t('Normenbibliotheek')}</h2>
          <p className="wi-project-setup-note">{t('Een normverwijzing is geen goedkeuring. Controleer ook de contractueel afgesproken eisen en uitzonderingen.')}</p>
          <Link to="/instellingen/normeringen" target="_blank" rel="noopener noreferrer">{t('Normen en toepassingen bekijken')}</Link>
        </Card> : null}
        {step === 1 ? <Card className="wi-panel"><h2>{t('Projectbronnen')}</h2>{savedId ? <>
          <p className="wi-project-setup-note">{t('Koppel de onderbouwing aan dit project. Een standaardwaarde is nog geen goedgekeurd bewijs.')}</p>
          <div className="wi-project-source-actions">{(['wps', 'materials', 'welders'] as const).map(kind => <Button key={kind} type="button" variant="secondary" onClick={() => setSourceKind(kind)}>{kind === 'wps' ? t('WPS / WPQR') : kind === 'materials' ? t('Materialen') : t('Lassers')}</Button>)}</div>
          <p><Link to={`/projecten/${savedId}/documenten`}>{t('Documenten toevoegen of bekijken')}</Link></p>
        </> : <p className="wi-project-setup-note">{t('Na het opslaan kun je documenten en onderbouwing aan dit project koppelen. Er zijn nog geen projectbronnen opgeslagen.')}</p>}</Card> : null}
        <Message>{edit ? t('De gekozen basis geldt voor toekomstige inspecties. Bestaande resultaten behouden hun eigen bronversie.') : t('Je project wordt aangemaakt nadat ook de noodzakelijke uitgangspunten zijn ingevuld.')}</Message>
      </aside>
    </div> : null}
    {sourceKind && savedId ? <ProjectSourceLinksModal projectId={savedId} projectName={form.name} kind={sourceKind} onClose={() => setSourceKind(null)} /> : null}
    <ConfirmDialog open={blocker.state === 'blocked'} title={t('Niet-opgeslagen projectgegevens')} description={t('Je wijzigingen zijn nog niet opgeslagen. Wil je deze pagina verlaten?')} confirmLabel={t('Verlaten zonder opslaan')} danger onConfirm={() => { dirtyRef.current = false; if (blocker.state === 'blocked') blocker.proceed(); }} onClose={() => { if (blocker.state === 'blocked') blocker.reset(); }} />
  </MobilePageScaffold>;
}
