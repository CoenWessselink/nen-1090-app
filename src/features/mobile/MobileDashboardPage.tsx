import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, Plus, RefreshCw } from "lucide-react";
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
import { WorkPhoto } from '@/components/media/WorkPhoto';

function WorkQueueStatus({ item }: { item: WorkItem }) {
  return item.weld_id ? (
    <InspectionStatus value={item.status} />
  ) : (
    <span>
      {item.status === "released"
        ? "Vrijgegeven"
        : item.status === "draft"
          ? "Concept"
          : "Actie nodig"}
    </span>
  );
}

export function MobileDashboardPage() {
  const navigate = useNavigate();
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
    action: support ? "Bekijken" : item.next_action || "Bekijken",
    project: item.project_name || item.project_number || item.project_id,
  }));
  return (
    <MobilePageScaffold
      title="Werkoverzicht"
      photo="workshop"
      subtitle="Wat vraagt vandaag jouw aandacht?"
      rightSlot={
        <>
          <Button
            variant="secondary"
            onClick={() => void queue.refetch()}
            disabled={queue.isFetching}
            aria-label="Werkoverzicht vernieuwen"
          >
            <RefreshCw size={16} />
          </Button>
          {canCreateProjects ? (
            <Button onClick={() => navigate("/projecten/nieuw")}>
              <Plus size={16} /> Nieuw project
            </Button>
          ) : null}
        </>
      }
    >
      <ResourceState
        loading={queue.isPending}
        error={queue.error}
        onRetry={() => void queue.refetch()}
      />
      {summary.data?.example_project_available ? (
        <Message>
          Er staat een voorbeeldproject klaar. Het is herkenbaar gemarkeerd in
          je projectenoverzicht. <Link to="/projecten">Projecten openen</Link>
        </Message>
      ) : null}
      {!queue.isPending && !queue.isError ? (
        <>
          <div className="wi-grid-4">
            <Metric
              label="Open controles"
              value={counts?.open_inspections}
              note="Nog te beoordelen"
            />
            <Metric
              label="Afwijkingen"
              value={counts?.nonconformities}
              note="Vragen opvolging"
            />
            <Metric
              label="Documenten"
              value={counts?.documents_to_review}
              note="Bewijs controleren"
            />
            <Metric
              label="Conceptdossiers"
              value={counts?.draft_dossiers}
              note="Nog niet vrijgegeven"
            />
          </div>
          <div className="wi-split">
            <div>
              <h2>Vandaag aandacht nodig</h2>
              {tasks.length ? (
                <div className="wi-work-queue">
                  <div className="wi-table-wrap wi-work-queue-table">
                    <table className="wi-table">
                      <thead>
                        <tr>
                          <th>Project / las</th>
                          <th>Volgende stap</th>
                          <th>Status</th>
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
                    aria-label="Taken die aandacht nodig hebben"
                  >
                    {tasks.map(({ item, to, action, project }) => (
                      <li key={item.id} className="wi-work-task">
                        <div className="wi-work-task-title">
                          <Link to={to}>{item.title}</Link>
                          <p className="wi-work-task-project">{project}</p>
                        </div>
                        <div className="wi-work-task-status">
                          <span className="wi-work-task-label">Status</span>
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
                <ResourceState empty="Geen open taken gevonden.">
                  <p>
                    {canCreateProjects
                      ? "Je kunt een bestaand project openen of een nieuw project starten."
                      : "Open een project om de registraties en bewijsstukken te bekijken."}
                  </p>
                  <Button
                    variant="secondary"
                    onClick={() => navigate("/projecten")}
                  >
                    Projecten openen
                  </Button>
                </ResourceState>
              )}
            </div>
            <Card className="wi-panel">
              <WorkPhoto kind="inspection" className="wi-work-context-photo" />
              <h2>Mijn volgende stap</h2>
              {last ? (
                <>
                  <p className="wi-muted">
                    Je laatste inspectie is opgeslagen op{" "}
                    {dateTime(last.updated_at)}.
                  </p>
                  <p>
                    <strong>{last.title}</strong>
                  </p>
                  <p className="wi-muted">
                    {last.completed_checks !== undefined &&
                    last.total_checks !== undefined
                      ? `${last.completed_checks} van ${last.total_checks} controles beoordeeld`
                      : last.project_name}
                  </p>
                  <Button onClick={() => navigate(workItemPath(last))}>
                    {canInspect ? "Verder met controle" : "Inspectie bekijken"}
                  </Button>
                </>
              ) : (
                <p className="wi-muted">
                  {canInspect
                    ? "Open een project om een inspectie te beginnen."
                    : "Open een project om de inspecties te bekijken."}
                </p>
              )}
              <div className="wi-action-list" style={{ marginTop: 20 }}>
                <ActionLink
                  to="/projecten"
                  title="Projecten"
                  detail="Open een project of kies een las"
                />
                {!support ? (
                  <ActionLink
                    to="/rapportage"
                    title="Rapportages"
                    detail="Bekijk dossiers en rapporten"
                  />
                ) : null}
                {!support ? (
                  <ActionLink
                    to="/settings-v2"
                    title="Instellingen"
                    detail="Stamgegevens en controlebasis"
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
