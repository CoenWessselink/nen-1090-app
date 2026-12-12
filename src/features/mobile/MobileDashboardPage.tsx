import { t, useLanguage } from '@/i18n';
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, FolderKanban, Plus, RefreshCw } from "lucide-react";
import { getWorkQueue, type WorkItem } from "@/api/workflow";
import { getDashboardSummary } from "@/api/dashboard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MobilePageScaffold } from "./MobilePageScaffold";
import {
  ActionLink,
  dateTime,
  InspectionStatus,
  Message,
  Metric,
  ResourceState,
  useSupportReadScope,
} from "./WorkflowUI";
import { workItemPath } from "./workflowModel";
import { useAccess } from "@/hooks/useAccess";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useProjectContext } from "@/context/ProjectContext";
import { getProjects } from "@/api/projects";
import { projectClient, projectCode, projectTitle } from "./mobile-utils";
import { ProjectPicker } from "./ProjectPicker";
import { WorkPhoto } from '@/components/media/WorkPhoto';

function DashboardProjectPicker() {
  useLanguage();
  const navigate = useNavigate();
  const { setProject } = useProjectContext();
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim());
  const projects = useQuery({
    queryKey: ["projects", "picker", search],
    queryFn: ({ signal }) => getProjects({ page: 1, limit: 20, search }, signal),
    staleTime: 30_000,
  });
  const rows = projects.isError ? [] : projects.data?.items || [];
  return (
    <div className="wi-project-picker">
      <strong><FolderKanban size={18} aria-hidden="true" />{t("Project zoeken")}</strong>
      <div className="wi-project-picker-field">
        <ProjectPicker
          label={t("Project zoeken")}
          placeholder={t("Zoek project op nummer, naam of opdrachtgever")}
          query={query}
          onQuery={setQuery}
          items={rows.map(project => ({
            id: String(project.id),
            label: [projectCode(project), projectTitle(project), projectClient(project)].join(" · "),
            keywords: search,
          }))}
          onOpen={id => {
            const row = rows.find(project => String(project.id) === id);
            if (!row) return;
            setProject({ id, name: projectTitle(row), projectnummer: projectCode(row) });
            navigate(`/projecten/${encodeURIComponent(id)}/overzicht`, { state: { returnTo: "/dashboard" } });
          }}
        />
      </div>
      {projects.isError ? (
        <Button type="button" variant="secondary" onClick={() => void projects.refetch()}>
          {t("Gegevens laden mislukt")} · {t("Opnieuw laden")}
        </Button>
      ) : (
        <span role="status">
          {projects.isPending ? t("Projecten laden...") :
            search && !rows.length ? t("Geen projecten gevonden.") : ""}
        </span>
      )}
    </div>
  );
}

function WorkQueueStatus({ item }: { item: WorkItem }) {
  useLanguage();
  return item.weld_id ? (
    <InspectionStatus value={item.status} />
  ) : (
    <span>
      {item.status === "released"
        ? t("Vrijgegeven")
        : item.status === "draft"
          ? t("Concept")
          : t("Actie nodig")}
    </span>
  );
}

export function MobileDashboardPage() {
  useLanguage();
  const navigate = useNavigate();
  const canReadProjects = useAccess("projects.read");
  const canCreateProjects = useAccess("projects.write");
  const canInspect = useAccess("welds.write");
  const support = useSupportReadScope();
  const queue = useQuery({
    queryKey: ["workflow", "queue"],
    queryFn: getWorkQueue,
  });
  const summary = useQuery({
    queryKey: ["dashboard", "summary"],
    queryFn: getDashboardSummary,
    enabled: canCreateProjects,
  });
  const counts = queue.data?.counts;
  const last = queue.data?.last_saved_inspection;
  const tasks = (queue.data?.items || []).map((item) => ({
    item,
    to:
      support && !item.weld_id
        ? `/projecten/${item.project_id}/overzicht`
        : workItemPath(item),
    action: support ? t("Bekijken") : item.next_action || t("Bekijken"),
    project: item.project_name || item.project_number || item.project_id,
  }));
  return (
    <MobilePageScaffold
      title={t("Werkoverzicht")}
      photo="workshop"
      subtitle={t("Wat vraagt vandaag jouw aandacht?")}
      rightSlot={
        <>
          <Button
            variant="secondary"
            onClick={() => void queue.refetch()}
            disabled={queue.isFetching}
            aria-label={t("Werkoverzicht vernieuwen")}
          >
            <RefreshCw size={16} />
          </Button>
          {canCreateProjects ? (
            <Button onClick={() => navigate("/projecten/nieuw")}>
              <Plus size={16} />{t(" Nieuw project")}</Button>
          ) : null}
        </>
      }
    >
      {canReadProjects && !support && <DashboardProjectPicker />}
      <ResourceState
        loading={queue.isPending}
        error={queue.error}
        onRetry={() => void queue.refetch()}
      />
      {summary.data?.example_project_available ? (
        <Message>{t("Er staat een voorbeeldproject klaar. Het is herkenbaar gemarkeerd in je projectenoverzicht. ")}<Link to="/projecten">{t("Projecten openen")}</Link>
        </Message>
      ) : null}
      {!queue.isPending && !queue.isError ? (
        <>
          <div className="wi-grid-4">
            <Metric
              label={t("Open controles")}
              value={counts?.open_inspections}
              note={t("Nog te beoordelen")}
            />
            <Metric
              label={t("Afwijkingen")}
              value={counts?.nonconformities}
              note={t("Vragen opvolging")}
            />
            <Metric
              label={t("Documenten")}
              value={counts?.documents_to_review}
              note={t("Bewijs controleren")}
            />
            <Metric
              label={t("Conceptdossiers")}
              value={counts?.draft_dossiers}
              note={t("Nog niet vrijgegeven")}
            />
          </div>
          <div className="wi-split">
            <div>
              <h2>{t("Vandaag aandacht nodig")}</h2>
              {tasks.length ? (
                <div className="wi-work-queue">
                  <div className="wi-table-wrap wi-work-queue-table">
                    <table className="wi-table">
                      <thead>
                        <tr>
                          <th>{t("Project / las")}</th>
                          <th>{t("Volgende stap")}</th>
                          <th>{t("Status")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tasks.map(({ item, to, action, project }) => (
                          <tr key={item.id}>
                            <td>
                              <Link to={to}>{item.title}</Link>
                              <small>{project}</small>
                            </td>
                            <td>
                              <Link to={to}>{action}</Link>
                            </td>
                            <td>
                              <WorkQueueStatus item={item} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <ul
                    className="wi-work-task-list"
                    role="list"
                    aria-label={t("Taken die aandacht nodig hebben")}
                  >
                    {tasks.map(({ item, to, action, project }) => (
                      <li key={item.id} className="wi-work-task">
                        <div className="wi-work-task-title">
                          <Link to={to}>{item.title}</Link>
                          <p className="wi-work-task-project">{project}</p>
                        </div>
                        <div className="wi-work-task-status">
                          <span className="wi-work-task-label">{t("Status")}</span>
                          <WorkQueueStatus item={item} />
                        </div>
                        <Link className="wi-work-task-action" to={to}>
                          <span>{action}</span>
                          <ChevronRight size={16} aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <ResourceState empty={t("Geen open taken gevonden.")}>
                  <p>
                    {canCreateProjects
                      ? t("Je kunt een bestaand project openen of een nieuw project starten.")
                      : t("Open een project om de registraties en bewijsstukken te bekijken.")}
                  </p>
                  <Button
                    variant="secondary"
                    onClick={() => navigate("/projecten")}
                  >{t("Projecten openen")}</Button>
                </ResourceState>
              )}
            </div>
            <Card className="wi-panel">
              <WorkPhoto kind="inspection" className="wi-work-context-photo" />
              <h2>{t("Laatste inspectie")}</h2>
              {last ? (
                <>
                  <p className="wi-muted">{t("Je laatste inspectie is opgeslagen op")}{" "}
                    {dateTime(last.updated_at)}.
                  </p>
                  <p>
                    <strong>{last.title}</strong>
                  </p>
                  <p className="wi-muted">
                    {last.completed_checks !== undefined &&
                    last.total_checks !== undefined
                      ? t("{value0} van {value1} controles beoordeeld", { value0: last.completed_checks, value1: last.total_checks })
                      : last.project_name}
                  </p>
                  <Button onClick={() => navigate(workItemPath(last))}>
                    {canInspect ? t("Inspectie openen") : t("Inspectie bekijken")}
                  </Button>
                </>
              ) : (
                <p className="wi-muted">
                  {canInspect
                    ? t("Open een project om een inspectie te beginnen.")
                    : t("Open een project om de inspecties te bekijken.")}
                </p>
              )}
              <div className="wi-action-list" style={{ marginTop: 20 }}>
                <ActionLink
                  to="/projecten"
                  title={t("Projecten")}
                  detail={t("Open een project of kies een las")}
                />
                {!support ? (
                  <ActionLink
                    to="/rapportage"
                    title={t("Rapportages")}
                    detail={t("Bekijk dossiers en rapporten")}
                  />
                ) : null}
                {!support ? (
                  <ActionLink
                    to="/settings-v2"
                    title={t("Instellingen")}
                    detail={t("Stamgegevens en controlebasis")}
                  />
                ) : null}
              </div>
            </Card>
          </div>
        </>
      ) : null}
    </MobilePageScaffold>
  );
}
