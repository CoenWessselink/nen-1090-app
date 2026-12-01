import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { getReports } from "@/api/reports";
import { getProjects } from "@/api/projects";
import { openDownloadUrl } from "@/utils/download";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/modal/Modal";
import { MobilePageScaffold } from "./MobilePageScaffold";
import {
  Message,
  ResourceState,
  dateTime,
  useSupportReadScope,
} from "./WorkflowUI";
import { reviewStatusLabel } from "./workflowModel";
import { useAccess } from "@/hooks/useAccess";
export function MobileRapportagePage() {
  const support = useSupportReadScope();
  if (support)
    return (
      <MobilePageScaffold title="Rapportages" backTo="/dashboard">
        <Message>
          Rapportexports vallen buiten deze meekijksessie. Open een project om
          de inspecties en dossierbeoordeling te bekijken.
        </Message>
      </MobilePageScaffold>
    );
  return <Reports />;
}
function Reports() {
  const writable = useAccess("projects.write");
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const [selected, setSelected] = useState("");
  const reports = useQuery({
    queryKey: ["reports", page, search],
    queryFn: () => getReports({ page, limit: 25, search }),
  });
  const projects = useQuery({
    queryKey: ["report-project-picker", projectSearch],
    queryFn: () => getProjects({ search: projectSearch, limit: 100 }),
    enabled: open,
  });
  const rows = reports.data?.items || [];
  return (
    <MobilePageScaffold
      title="Rapportages"
      subtitle="Opgeslagen rapporten en nieuwe rapportvoorbeelden per project."
      rightSlot={
        writable ? (
          <Button onClick={() => setOpen(true)}>Nieuw rapport</Button>
        ) : null
      }
    >
      <label className="wi-field">
        Rapport zoeken
        <Input
          value={search}
          placeholder="Project, rapportnaam of type"
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </label>
      {error ? <Message tone="error">{error}</Message> : null}
      <ResourceState
        loading={reports.isPending}
        error={reports.error}
        onRetry={() => reports.refetch()}
        empty={
          !rows.length ? "Nog geen opgeslagen rapporten gevonden." : undefined
        }
      >
        <div className="wi-table-wrap">
          <table className="wi-table">
            <thead>
              <tr>
                <th>Rapport</th>
                <th>Project</th>
                <th>Aangemaakt</th>
                <th>Status</th>
                <th>Acties</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={String(row.id)}>
                  <td>
                    <strong>{String(row.title || "Rapport")}</strong>
                    <small>{String(row.type || "CE-rapport")}</small>
                  </td>
                  <td>
                    {String(
                      row.project_name || row.project_id || "Project onbekend",
                    )}
                  </td>
                  <td>{dateTime(row.created_at)}</td>
                  <td>
                    <Badge
                      tone={row.status === "released" ? "success" : "neutral"}
                    >
                      {reviewStatusLabel(row.status)}
                    </Badge>
                  </td>
                  <td>
                    <div className="wi-actions">
                      {row.project_id ? (
                        <>
                          <Link to={`/projecten/${row.project_id}/ce-report`}>
                            Actueel voorbeeld
                          </Link>
                          <Link
                            to={`/projecten/${row.project_id}/ce-v2?tab=review`}
                          >
                            Beoordelen
                          </Link>
                          <Link to={`/projecten/${row.project_id}/overzicht`}>
                            Project
                          </Link>
                        </>
                      ) : null}
                      {row.pdf_url || row.download_url ? (
                        <Button
                          variant="ghost"
                          onClick={async () => {
                            try {
                              await openDownloadUrl(
                                String(row.pdf_url || row.download_url),
                                String(`Rapport-${row.id}.pdf`),
                              );
                            } catch (e) {
                              setError(
                                e instanceof Error
                                  ? e.message
                                  : "Download mislukt.",
                              );
                            }
                          }}
                        >
                          Opgeslagen bestand
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ResourceState>
      <div className="wi-pagination">
        <span>
          {reports.data?.total ?? "Onbekend"} rapporten · pagina {page}
        </span>
        <div className="wi-actions">
          <Button
            variant="secondary"
            disabled={page === 1}
            onClick={() => setPage((value) => value - 1)}
          >
            Vorige
          </Button>
          <Button
            variant="secondary"
            disabled={page * 25 >= (reports.data?.total || 0)}
            onClick={() => setPage((value) => value + 1)}
          >
            Volgende
          </Button>
        </div>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Nieuw rapport">
        <div className="wi-workflow-body">
          <p>
            Kies eerst het project. Controleer daarna de brongegevens,
            beoordeling en vrijgave.
          </p>
          <label className="wi-field">
            Project zoeken
            <Input
              value={projectSearch}
              onChange={(e) => setProjectSearch(e.target.value)}
            />
          </label>
          <ResourceState
            loading={projects.isPending}
            error={projects.error}
            onRetry={() => projects.refetch()}
          >
            <label className="wi-field">
              Project
              <select
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                <option value="">Kies een project</option>
                {projects.data?.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {String(item.project_number || item.code || "")} ·{" "}
                    {String(item.name)}
                  </option>
                ))}
              </select>
            </label>
          </ResourceState>
          <div className="wi-actions">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Annuleren
            </Button>
            <Button
              disabled={!selected}
              onClick={() =>
                navigate(`/projecten/${selected}/ce-v2?tab=review`)
              }
            >
              Dossier controleren
            </Button>
          </div>
        </div>
      </Modal>
    </MobilePageScaffold>
  );
}
