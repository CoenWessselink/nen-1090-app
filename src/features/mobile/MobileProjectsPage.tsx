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
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ConfirmDialog } from "@/components/confirm-dialog/ConfirmDialog";
import { MobilePageScaffold } from "./MobilePageScaffold";
import { Message, ResourceState } from "./WorkflowUI";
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
  { value: "concept", label: "Concept" },
  { value: "in_controle", label: "In controle" },
  { value: "niet_conform", label: "Niet conform" },
  { value: "conform", label: "Conform" },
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
    "Onbekend"
  );
}

function ProjectProgressDetails({ projectId }: { projectId: string }) {
  const welds = useQuery({
    queryKey: ["project", projectId, "weld-progress"],
    queryFn: () => getProjectWelds(projectId, { page: 1, limit: 100 }),
    staleTime: 30_000,
  });
  if (welds.isPending) return <span>Wordt geladen…</span>;
  if (welds.isError)
    return <span title="Lasgegevens niet geladen">Niet beschikbaar</span>;
  const summary = weldSummary(welds.data.items, welds.data.total);
  return <InspectionProgress summary={summary} />;
}
function InspectionProgress({
  summary,
}: {
  summary: Pick<ReturnType<typeof weldSummary>, "total" | "assessed" | "rejected" | "complete">;
}) {
  return (
    <>
      <span className="wi-count">
        {summary.complete
          ? `${summary.assessed} / ${summary.total}`
          : `Minstens ${summary.assessed} / ${summary.total}`}
      </span>
      <small>
        {summary.rejected
          ? `${summary.rejected} afwijking(en)`
          : summary.total
            ? "Expliciet beoordeeld"
            : "Nog geen lassen"}
      </small>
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
        ? "Laden…"
        : review.isError
          ? "Niet beschikbaar"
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
  const writable = useAccess("projects.write");
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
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
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(values)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        if (options.resetPage) next.delete("page");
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
          {projectExecutionClass(project)} · Projectstatus:{" "}
          {projectStatusLabel(project.status)}
          {project.is_example || project.is_demo ? " · Voorbeeldproject" : ""}
        </small>
      </div>
    );
  }
  function projectActions(project: Project) {
    return (
      <div className="wi-actions project-list-actions">
        <Link to={`/projecten/${project.id}/lassen`} state={{ returnTo }}>
          Lassen openen
        </Link>
        {writable ? (
          <>
            <Button
              variant="ghost"
              onClick={() =>
                navigate(`/projecten/${project.id}/bewerken`, {
                  state: { returnTo },
                })
              }
              aria-label={`Bewerk ${projectTitle(project)}`}
            >
              <Pencil size={16} />
            </Button>
            <Button
              variant="ghost"
              onClick={() => setTarget(project)}
              aria-label={`Verwijder ${projectTitle(project)}`}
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
      setError(e instanceof Error ? e.message : "Project verwijderen mislukt.");
    } finally {
      setDeleting(false);
    }
  }
  return (
    <MobilePageScaffold
      title="Projecten"
      photo="project"
      subtitle="Overzicht met behoud van filters en selectie."
      rightSlot={
        writable ? (
          <Button
            onClick={() =>
              navigate("/projecten/nieuw", { state: { returnTo } })
            }
          >
            <Plus size={16} /> Nieuw project
          </Button>
        ) : null
      }
    >
      <div className="wi-toolbar project-list-toolbar">
        <label className="wi-field project-list-search">
          Zoeken
          <Input
            value={search}
            onChange={(e) =>
              updateFilters(
                { q: e.target.value },
                { resetPage: true, replace: true },
              )
            }
            placeholder="Projectnaam, nummer of opdrachtgever"
          />
        </label>
        <label className="wi-field project-list-status">
          Status
          <Select
            value={status}
            onChange={(e) =>
              updateFilters({ status: e.target.value }, { resetPage: true })
            }
          >
            <option value="">Alle projectstatussen</option>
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
        <label className="wi-field project-list-view">
          Weergave
          <Select
            value={view}
            onChange={(e) => updateFilters({ view: e.target.value })}
          >
            <option value="table">Tabel</option>
            <option value="cards">Kaarten</option>
          </Select>
        </label>
        <Button
          variant="secondary"
          disabled={search !== debouncedSearch || projects.isFetching}
          onClick={() => void projects.refetch()}
        >
          Vernieuwen
        </Button>
      </div>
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
              <ul className="project-list-cards" aria-label="Projecten">
                {projects.data.items.map((project) => (
                  <li key={project.id} className="project-list-card">
                    {projectIdentity(project)}
                    <dl>
                      <div>
                        <dt>Opdrachtgever</dt>
                        <dd>{projectClient(project)}</dd>
                      </div>
                      <div>
                        <dt>Inspecties</dt>
                        <dd>
                          <ProjectProgress project={project} />
                        </dd>
                      </div>
                      <div>
                        <dt>Dossier</dt>
                        <dd>
                          <ProjectRelease project={project} />
                        </dd>
                      </div>
                    </dl>
                    <div className="project-list-card-footer">
                      <span className="project-list-step-label">
                        Volgende stap
                      </span>
                      {projectActions(project)}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="wi-table-wrap project-list-table">
                <table className="wi-table" aria-label="Projecten">
                  <thead>
                    <tr>
                      <th scope="col">Project</th>
                      <th scope="col">Opdrachtgever</th>
                      <th scope="col">Inspecties</th>
                      <th scope="col">Dossier</th>
                      <th scope="col">Volgende stap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projects.data.items.map((project) => (
                      <tr key={project.id}>
                        <td>{projectIdentity(project)}</td>
                        <td>{projectClient(project)}</td>
                        <td>
                          <ProjectProgress project={project} />
                        </td>
                        <td>
                          <ProjectRelease project={project} />
                        </td>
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
                  ? "Geen projecten voor deze filters."
                  : "Nog geen projecten."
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
                >
                  Filters wissen
                </Button>
              ) : writable ? (
                <Button
                  onClick={() =>
                    navigate("/projecten/nieuw", { state: { returnTo } })
                  }
                >
                  Project aanmaken
                </Button>
              ) : null}
            </ResourceState>
          ) : null}
          <div className="wi-pagination">
            <span>
              {projects.data.total} projecten · pagina {page}
            </span>
            <div className="wi-actions">
              <Button
                variant="secondary"
                disabled={page <= 1}
                onClick={() => updateFilters({ page: String(page - 1) })}
              >
                Vorige
              </Button>
              <Button
                variant="secondary"
                disabled={page * 20 >= projects.data.total}
                onClick={() => updateFilters({ page: String(page + 1) })}
              >
                Volgende
              </Button>
            </div>
          </div>
        </>
      ) : null}
      <ConfirmDialog
        open={Boolean(target)}
        title="Project verwijderen"
        description={`Project “${target ? projectTitle(target) : ""}” en de gekoppelde lassen, inspecties en documenten worden verwijderd. Deze actie kan niet ongedaan worden gemaakt.`}
        danger
        confirmLabel={deleting ? "Verwijderen…" : "Project verwijderen"}
        onConfirm={remove}
        onClose={() => {
          if (!deleting) setTarget(null);
        }}
      />
    </MobilePageScaffold>
  );
}
