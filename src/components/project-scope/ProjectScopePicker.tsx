import { t, useLanguage } from '@/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderKanban, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

import { InlineMessage } from '@/components/feedback/InlineMessage';
import { LoadingState } from '@/components/feedback/LoadingState';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useProjects } from '@/hooks/useProjects';
import { useProjectContext } from '@/context/ProjectContext';
import type { Project } from '@/types/domain';

function targetPathForSelection(pathname: string, projectId: string) {
  if (pathname === '/dashboard') return `/projecten/${encodeURIComponent(projectId)}/overzicht`;
  if (pathname.includes('/ce-dossier') || pathname.includes('/ce-v2')) return `/projecten/${projectId}/ce-v2`;
  if (pathname.includes('/welds') || pathname.includes('/lascontrole')) return `/projecten/${projectId}/lassen`;
  if (pathname.includes('/projecten/')) return `/projecten/${projectId}/overzicht`;
  if (pathname.includes('/projecten')) return `/projecten/${projectId}/overzicht`;
  return '';
}

function projectText(project: Project & Record<string, unknown>, key: string, fallback = ''): string {
  const value = project[key];
  return value === undefined || value === null ? fallback : String(value);
}

export function ProjectScopePicker({
  description = t("Selecteer een projectcontext voor project-scoped schermen."),
  compact = false,
}: { description?: string; compact?: boolean }) {
  useLanguage();
  const { activeProject, projectLabel, hasProject, setProject, clearProject } = useProjectContext();
  const [search, setSearch] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const query = useDebouncedValue(search.trim());
  const projectsQuery = useProjects({ page: 1, limit: 20, search: query || undefined });

  const rows = useMemo<Project[]>(() => (projectsQuery.data?.items || []) as Project[], [projectsQuery.data]);

  const pickerHost = useRef<HTMLDivElement>(null);
  const onPick = useRef<(id: string) => void>(() => {});
  onPick.current = id => {
    const project = rows.find(row => String(row.id) === id);
    if (!project) return;
    const name = projectText(project, 'name', projectText(project, 'omschrijving'));
    setProject({id, name, projectnummer: projectText(project, 'projectnummer', id)});
    const target = targetPathForSelection(location.pathname, id);
    if (target && location.pathname !== target) navigate(target);
  };
  const placeholder = t("Zoek project op nummer, naam of opdrachtgever");
  useEffect(() => {
    const field = document.createElement('cws-project-search');
    field.setAttribute('placeholder', placeholder);
    field.setAttribute('label', t("Project zoeken"));
    // Reopening the field after a cancelled search starts with the full list.
    field.addEventListener('focusin', () => setSearch(''));
    field.addEventListener('keydown', event => {
      if (event.key === 'Escape') setSearch('');
    }, true);
    field.setAttribute('clear-label', t("Zoekopdracht wissen"));
    field.addEventListener('cws-query', (e: CustomEvent<string>) => setSearch(e.detail));
    field.addEventListener('cws-project', (e: CustomEvent<string>) => onPick.current(e.detail));
    pickerHost.current?.replaceChildren(field);
    return () => field.remove();
  }, [placeholder]);
  useEffect(() => {
    const field = pickerHost.current?.firstElementChild as HTMLElement & {setItems: (items: {id:string,label:string}[], value:string) => void};
    const options = rows.map(row => ({id:String(row.id),label:[row.projectnummer, projectText(row,'name',projectText(row,'omschrijving')), projectText(row,'client_name',projectText(row,'opdrachtgever'))].filter(Boolean).join(' · ')}));
    if (!compact && activeProject && !options.some(p=>p.id===String(activeProject.id))) options.push({id:String(activeProject.id),label:projectLabel});
    let current = true;
    customElements.whenDefined('cws-project-search').then(()=>{if(current) field?.setItems(options,String(activeProject?.id??''));});
    return () => {current=false;};
  }, [rows, activeProject, projectLabel, placeholder, compact]);
  if (compact) {
    return (
      <div className="wi-project-picker">
        <strong><FolderKanban size={18} aria-hidden="true" />{t("Project zoeken")}</strong>
        <div ref={pickerHost} className="wi-project-picker-field" />
        {projectsQuery.isError ? (
          <Button type="button" variant="secondary" onClick={() => void projectsQuery.refetch()}>
            {t("Gegevens laden mislukt")} · {t("Opnieuw laden")}
          </Button>
        ) : (
          <span role="status">
            {projectsQuery.isLoading ? t("Projecten laden...") :
              query && !rows.length ? t("Geen projecten gevonden.") : ''}
          </span>
        )}
      </div>
    );
  }
  return (
    <Card>
      <div className="section-title-row">
        <h3><FolderKanban size={18} />{t(" Projectscope")}</h3>
        {hasProject ? <Button variant="secondary" onClick={() => { clearProject(); navigate('/projecten'); }}><X size={16} />{t(" Wis project")}</Button> : null}
      </div>
      <div className="list-subtle" style={{ marginBottom: 12 }}>{description}</div>
      {hasProject ? <InlineMessage tone="success">{t("Actief project: {value0}", { value0: projectLabel })}</InlineMessage> : <InlineMessage tone="danger">{t("Nog geen project geselecteerd. Kies hieronder een project om documenten, welds en CE-dossier project-scoped te openen.")}</InlineMessage>}
      <div ref={pickerHost} style={{ marginTop: 12 }} />
      {projectsQuery.isLoading ? <LoadingState label={t("Projecten laden...")} /> : null}
      {!projectsQuery.isLoading ? (
        <div className="list-stack compact-list" style={{ marginTop: 12 }}>
          {rows.slice(0, 6).map((project) => {
            const row = project as Project & Record<string, unknown>;
            const id = String(row.id);
            const selected = String(activeProject?.id) === id;
            const name = projectText(row, 'name', projectText(row, 'omschrijving'));
            const number = projectText(row, 'projectnummer', id);
            const client = projectText(row, 'client_name', projectText(row, 'opdrachtgever'));
            return (
              <div className="list-row" key={id}>
                <div>
                  <strong>{String(number || name || id)}</strong>
                  <div className="list-subtle">{name} {client ? t("· {value0}", { value0: client }) : ''}</div>
                </div>
                <div className="row-actions">
                  <Button
                    variant={selected ? 'secondary' : 'primary'}
                    onClick={() => {
                      setProject({ id, name: String(name || client || ''), projectnummer: String(number || '') });
                      const target = targetPathForSelection(location.pathname, id);
                      if (target && location.pathname !== target) navigate(target);
                    }}
                  >
                    {selected ? t("Actief") : t("Gebruik dit project")}
                  </Button>
                  <Button variant="secondary" onClick={() => navigate(`/projecten/${id}`)}>{t("Open project")}</Button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </Card>
  );
}
