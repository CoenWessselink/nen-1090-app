import { t, useLanguage } from '@/i18n';
import { useAccess } from "@/hooks/useAccess";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { deleteProject, getProjectWelds, getProjects } from "@/api/projects";
import { getDossierReview } from "@/api/workflow";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { usePersonalList } from './usePersonalList';
import { ProjectPicker } from "./ProjectPicker";
import { Select } from "@/components/ui/Select";
import { ConfirmDialog } from "@/components/confirm-dialog/ConfirmDialog";
import { MobilePageScaffold } from "./MobilePageScaffold";
import { Message, ResourceState, useSupportReadScope } from "./WorkflowUI";
import {
  projectClient,
  projectCode,
  projectExecutionClass,
  projectTitle,
} from "./mobile-utils";
import { reviewStatusLabel, weldSummary } from "./workflowModel";
import type { Project } from "@/types/domain";
import "./project-list.css";

const PROJECT_STATUSES = [
  { value: "concept", get label() { return t("Concept"); } },
  { value: "in_controle", get label() { return t("In controle"); } },
  { value: "niet_conform", get label() { return t("Niet conform"); } },
  { value: "conform", get label() { return t("Conform"); } },
];
const SMALL_SCREEN = "(max-width: 760px)";
function subscribeSmallScreen(onChange: () => void) {
  const media = window.matchMedia(SMALL_SCREEN);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
function readSmallScreen() {
  return window.matchMedia(SMALL_SCREEN).matches;
}
function projectStatusLabel(value?: string) {
  return (
    PROJECT_STATUSES.find((item) => item.value === value)?.label ||
    value ||
    t("Onbekend")
  );
}

function ProjectProgressDetails({ projectId }: { projectId: string }) {
  useLanguage();
  const welds = useQuery({
    queryKey: ["project", projectId, "weld-progress"],
    queryFn: () => getProjectWelds(projectId, { page: 1, limit: 100 }),
    staleTime: 30_000,
  });
  if (welds.isPending) return <span>{t("Wordt geladen…")}</span>;
  if (welds.isError)
    return <span title={t("Lasgegevens niet geladen")}>{t("Niet beschikbaar")}</span>;
  const summary = weldSummary(welds.data.items, welds.data.total);
  return <InspectionProgress summary={summary} />;
}
function InspectionProgress({
  summary,
}: {
  summary: Pick<ReturnType<typeof weldSummary>, "total" | "assessed" | "rejected" | "complete">;
}) {
  useLanguage();
  return (
    <>
      <span className="wi-count">
        {summary.complete
          ? t("{value0} / {value1}", { value0: summary.assessed, value1: summary.total })
          : t("Minstens {value0} / {value1}", { value0: summary.assessed, value1: summary.total })}
      </span>
      <small>
        {summary.rejected
          ? t("{value0} afwijking(en)", { value0: summary.rejected })
          : summary.total
            ? t("Expliciet beoordeeld")
            : t("Nog geen lassen")}
      </small>
      {summary.complete && summary.total > 0 && (
        <small>{t("{done} conform of n.v.t. · {pending} open", {
          done: summary.assessed - summary.rejected,
          pending: summary.total - summary.assessed,
        })}</small>
      )}
    </>
  );
}
function ProjectProgress({ project }: { project: Project }) {
  return project.summary ? (
    <InspectionProgress
      summary={{ ...project.summary.inspections, complete: true }}
    />
  ) : (
    <ProjectProgressDetails projectId={project.id} />
  );
}
function ProjectReleaseDetails({ projectId }: { projectId: string }) {
  useLanguage();
  const review = useQuery({
    queryKey: ["project", projectId, "review"],
    queryFn: () => getDossierReview(projectId),
    staleTime: 30_000,
  });
  return (
    <Badge
      tone={
        review.data?.status === "released"
          ? "success"
          : review.data?.status === "changes_requested"
            ? "warning"
            : "neutral"
      }
    >
      {review.isPending
        ? t("Laden…")
        : review.isError
          ? t("Niet beschikbaar")
          : reviewStatusLabel(review.data?.status)}
    </Badge>
  );
}
function ProjectRelease({ project }: { project: Project }) {
  if (!project.summary) return <ProjectReleaseDetails projectId={project.id} />;
  const status = project.summary.dossier.status;
  return (
    <Badge
      tone={
        status === "released"
          ? "success"
          : status === "changes_requested"
            ? "warning"
            : "neutral"
      }
    >
      {reviewStatusLabel(status)}
    </Badge>
  );
}
export function MobileProjectsPage() {
  useLanguage();
  const writable = useAccess("projects.write");
  const readable = useAccess("projects.read");
  const support = useSupportReadScope();
  const platform = useAccess("tenants.read");
  const navigate = useNavigate();
  const location = useLocation();
  const [, setParams] = useSearchParams();
  const personal = usePersonalList('projects', {
    client: t("Opdrachtgever"), inspections: t("Inspecties"), dossier: t("Dossier"),
  });
  const {params} = personal;
  const search = params.get("q") || "";
  const debouncedSearch = useDebouncedValue(search, 250);
  const status = params.get("status") || "";
  const pageValue = Number(params.get("page"));
  const page = Number.isSafeInteger(pageValue) && pageValue > 0 ? pageValue : 1;
  const view = params.get("view") === "cards" ? "cards" : "table";
  const smallScreen = useSyncExternalStore(
    subscribeSmallScreen,
    readSmallScreen,
    () => false,
  );
  const cardView = smallScreen || view === "cards";
  const [target, setTarget] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const projects = useQuery({
    queryKey: ["projects", "overview", debouncedSearch, status, page],
    queryFn: ({ signal }) =>
      getProjects(
        { search: debouncedSearch, status: status || undefined, page, limit: 20, include_summary: true },
        signal,
      ),
    enabled: search === debouncedSearch,
    staleTime: 30_000,
  });
  const returnTo = location.pathname + location.search;
  function updateFilters(
    values: Record<string, string | null>,
    options: { resetPage?: boolean; replace?: boolean } = {},
  ) {
    setParams(
      () => {
        const next = new URLSearchParams(params);
        for (const [key, value] of Object.entries(values)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        if (options.resetPage) next.delete("page");
        if (personal.hasFilters && !next.has("view")) next.set("view", view);
        return next;
      },
      { replace: options.replace || false },
    );
  }
  function projectIdentity(project: Project) {
    return (
      <div className="project-list-identity">
        <Link to={`/projecten/${project.id}/overzicht`} state={{ returnTo }}>
          {projectCode(project)} · {projectTitle(project)}
        </Link>
        <small>
          {projectExecutionClass(project)}{t(" · Projectstatus:")}{" "}
          {projectStatusLabel(project.status)}
          {project.is_example || project.is_demo ? t(" · Voorbeeldproject") : ""}
        </small>
      </div>
    );
  }
  function projectActions(project: Project) {
    const counts = project.summary?.inspections;
    const to = !counts || !counts.total ? `/projecten/${project.id}/overzicht`
      : counts.assessed < counts.total ? `/projecten/${project.id}/lassen?view=all`
      : counts.rejected ? `/projecten/${project.id}/lassen?view=defects`
      : `/projecten/${project.id}/ce-v2`;
    const action = !counts || !counts.total ? t("Project hervatten")
      : counts.assessed < counts.total ? t("Lassen controleren")
      : counts.rejected ? t("Afwijkingen opvolgen") : t("Rapportage openen");
    return (
      <div className="wi-actions project-list-actions">
        <Link to={to} state={{ returnTo }}>{action}</Link>
        {writable ? (
          <>
            <Button
              variant="ghost"
              onClick={() =>
                navigate(`/projecten/${project.id}/bewerken`, {
                  state: { returnTo },
                })
              }
              aria-label={t("Bewerk {value0}", { value0: projectTitle(project) })}
            >
              <Pencil size={16} />
            </Button>
            <Button
              variant="ghost"
              onClick={() => setTarget(project)}
              aria-label={t("Verwijder {value0}", { value0: projectTitle(project) })}
            >
              <Trash2 size={16} />
            </Button>
          </>
        ) : null}
      </div>
    );
  }
  async function remove() {
    if (!writable || !target || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteProject(target.id);
      setTarget(null);
      if (projects.data?.items.length === 1 && page > 1)
        updateFilters({ page: String(page - 1) });
      else await projects.refetch();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Project verwijderen mislukt."));
    } finally {
      setDeleting(false);
    }
  }
  return (
    <MobilePageScaffold
      title={t("Projecten")}
      photo="project"
      subtitle={t("Overzicht met behoud van filters en selectie.")}
      rightSlot={<>
        {readable && !support && !platform && <Link className="btn btn-secondary" to="/projecten/uitnodigingen">
          {t("Projectuitnodigingen")}
        </Link>}
        {writable ? (
          <Button
            onClick={() =>
              navigate("/projecten/nieuw", { state: { returnTo } })
            }
          >
            <Plus size={16} />{t(" Nieuw project")}</Button>
        ) : null}
      </>}
    >
      <div className="wi-toolbar project-list-toolbar">
        <label className="wi-field project-list-search">{t("Zoeken")}<ProjectPicker
            label={t("Zoeken")}
            placeholder={t("Projectnaam, nummer of opdrachtgever")}
            query={search}
            items={!projects.isError
              ? (projects.data?.items || []).map(project => ({
                  id: String(project.id),
                  label: [projectCode(project), projectTitle(project)].join(" · "),
                  keywords: [projectClient(project), debouncedSearch].join(" "),
                }))
              : []}
            onQuery={q => updateFilters({ q }, { resetPage: true, replace: true })}
            onOpen={id => navigate(`/projecten/${encodeURIComponent(id)}/overzicht`, { state: { returnTo } })}
          />
        </label>
        <label className="wi-field project-list-status">{t("Status")}<Select
            value={status}
            onChange={(e) =>
              updateFilters({ status: e.target.value }, { resetPage: true })
            }
          >
            <option value="">{t("Alle projectstatussen")}</option>
            {PROJECT_STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
            {status &&
            !PROJECT_STATUSES.some((item) => item.value === status) ? (
              <option value={status}>{status}</option>
            ) : null}
          </Select>
        </label>
        <label className="wi-field project-list-view">{t("Weergave")}<Select
            value={view}
            onChange={(e) => updateFilters({ view: e.target.value })}
          >
            <option value="table">{t("Tabel")}</option>
            <option value="cards">{t("Kaarten")}</option>
          </Select>
        </label>
        <Button
          variant="secondary"
          disabled={search !== debouncedSearch || projects.isFetching}
          onClick={() => void projects.refetch()}
        >{t("Vernieuwen")}</Button>
      </div>
      {personal.controls}
      {error ? <Message tone="error">{error}</Message> : null}
      <ResourceState
        loading={projects.isPending}
        error={projects.error}
        onRetry={() => void projects.refetch()}
      />
      {projects.data ? (
        <>
          {projects.data.items.length ? (
            cardView ? (
              <ul style={personal.style} className="project-list-cards" aria-label={t("Projecten")}>
                {projects.data.items.map((project) => (
                  <li key={project.id} className="project-list-card">
                    {projectIdentity(project)}
                    <dl>
                      {personal.shown('client') && <div>
                        <dt>{t("Opdrachtgever")}</dt>
                        <dd>{projectClient(project)}</dd>
                      </div>}
                      {personal.shown('inspections') && <div>
                        <dt>{t("Inspecties")}</dt>
                        <dd>
                          <ProjectProgress project={project} />
                        </dd>
                      </div>}
                      {personal.shown('dossier') && <div>
                        <dt>{t("Dossier")}</dt>
                        <dd>
                          <ProjectRelease project={project} />
                        </dd>
                      </div>}
                    </dl>
                    <div className="project-list-card-footer">
                      <span className="project-list-step-label">{t("Volgende stap")}</span>
                      {projectActions(project)}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="wi-table-wrap project-list-table">
                <table style={personal.style} className="wi-table" aria-label={t("Projecten")}>
                  <thead>
                    <tr>
                      <th scope="col">{t("Project")}</th>
                      {personal.shown('client') && <th scope="col">{t("Opdrachtgever")}</th>}
                      {personal.shown('inspections') && <th scope="col">{t("Inspecties")}</th>}
                      {personal.shown('dossier') && <th scope="col">{t("Dossier")}</th>}
                      <th scope="col">{t("Volgende stap")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projects.data.items.map((project) => (
                      <tr key={project.id}>
                        <td>{projectIdentity(project)}</td>
                        {personal.shown('client') && <td>{projectClient(project)}</td>}
                        {personal.shown('inspections') && <td>
                          <ProjectProgress project={project} />
                        </td>}
                        {personal.shown('dossier') && <td>
                          <ProjectRelease project={project} />
                        </td>}
                        <td>{projectActions(project)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : null}
          {!projects.data.items.length ? (
            <ResourceState
              empty={
                search || status
                  ? t("Geen projecten voor deze filters.")
                  : t("Nog geen projecten.")
              }
            >
              {search || status ? (
                <Button
                  variant="secondary"
                  onClick={() =>
                    updateFilters(
                      { q: null, status: null },
                      { resetPage: true },
                    )
                  }
                >{t("Filters wissen")}</Button>
              ) : writable ? (
                <Button
                  onClick={() =>
                    navigate("/projecten/nieuw", { state: { returnTo } })
                  }
                >{t("Project aanmaken")}</Button>
              ) : null}
            </ResourceState>
          ) : null}
          <div className="wi-pagination">
            <span>
              {projects.data.total}{t(" projecten · pagina ")}{page}
            </span>
            <div className="wi-actions">
              <Button
                variant="secondary"
                disabled={page <= 1}
                onClick={() => updateFilters({ page: String(page - 1) })}
              >{t("Vorige")}</Button>
              <Button
                variant="secondary"
                disabled={page * 20 >= projects.data.total}
                onClick={() => updateFilters({ page: String(page + 1) })}
              >{t("Volgende")}</Button>
            </div>
          </div>
        </>
      ) : null}
      <ConfirmDialog
        open={Boolean(target)}
        title={t("Project verwijderen")}
        description={t("Project “{value0}” en de gekoppelde lassen, inspecties en documenten worden verwijderd. Deze actie kan niet ongedaan worden gemaakt.", { value0: target ? projectTitle(target) : "" })}
        danger
        confirmLabel={deleting ? t("Verwijderen…") : t("Project verwijderen")}
        onConfirm={remove}
        onClose={() => {
          if (!deleting) setTarget(null);
        }}
      />
    </MobilePageScaffold>
  );
}
