import { useAccess } from "@/hooks/useAccess";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { getProject, getProjectWelds } from "@/api/projects";
import { deleteWeld } from "@/api/welds";
import { ConfirmDialog } from "@/components/confirm-dialog/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { MobilePageScaffold } from "./MobilePageScaffold";
import {
  InspectionStatus,
  Message,
  ProjectTabs,
  ResourceState,
  dateTime,
} from "./WorkflowUI";
import { normalizeApiError, weldNumber } from "./mobile-utils";
import { weldOutcome } from "./workflowModel";
import type { Weld } from "@/types/domain";

export function MobileWeldsPage() {
  const writable = useAccess("welds.write");
  const { projectId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const cache = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<Weld | null>(null);
  const [error, setError] = useState("");
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => getProject(projectId),
  });
  // The canonical endpoint returns the full collection. Pagination below never drops rows.
  const query = useQuery({
    queryKey: ["project-welds", projectId],
    queryFn: () => getProjectWelds(projectId),
  });
  const search = params.get("q") || "";
  const status = params.get("status") || "";
  const assembly = params.get("assembly") || "";
  const rows = (query.data?.items || []).filter(
    (row) =>
      (!assembly || String(row.assembly_id) === assembly) &&
      (!status || weldOutcome(row) === status) &&
      [
        row.weld_number,
        row.weld_no,
        row.location,
        row.wps,
        row.welder_name,
        row.welders,
      ].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
  );
  const pages = Math.max(1, Math.ceil(rows.length / 20));
  const page = Math.min(pages, Math.max(1, Number(params.get("page")) || 1));
  function filter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    setParams(next, { replace: true });
  }
  async function remove() {
    if (!writable || !selected || deleting) return;
    setDeleting(true);
    try {
      await deleteWeld(projectId, String(selected.id));
      setSelected(null);
      await cache.invalidateQueries({ queryKey: ["project-welds", projectId] });
      await cache.invalidateQueries({ queryKey: ["projects", "overview"] });
    } catch (e) {
      setError(normalizeApiError(e, "Las verwijderen mislukt."));
    } finally {
      setDeleting(false);
    }
  }
  return (
    <MobilePageScaffold
      title="Lassen"
      subtitle={String(project.data?.name || "Lasregistratie en inspecties")}
      backTo={`/projecten/${projectId}/overzicht`}
      rightSlot={
        writable ? (
          <Link
            className="btn btn-primary"
            to={`/projecten/${projectId}/lassen/nieuw${assembly ? `?assembly=${encodeURIComponent(assembly)}` : ""}`}
          >
            <Plus size={16} /> Nieuwe las
          </Link>
        ) : null
      }
    >
      <ProjectTabs projectId={projectId} active="lassen" />
      <div className="wi-toolbar">
        <label className="wi-field">
          Zoeken
          <Input
            value={search}
            placeholder="Lasnummer, locatie, WPS of lasser"
            onChange={(e) => filter("q", e.target.value)}
          />
        </label>
        <label className="wi-field">
          Inspectieresultaat
          <select
            value={status}
            onChange={(e) => filter("status", e.target.value)}
          >
            <option value="">Alle resultaten</option>
            <option value="uninspected">Niet gecontroleerd</option>
            <option value="not_conform">Niet conform</option>
            <option value="in_control">In controle / herinspectie</option>
            <option value="conform">Conform</option>
          </select>
        </label>
        {assembly ? (
          <Button variant="secondary" onClick={() => filter("assembly", "")}>
            Alle assemblages
          </Button>
        ) : null}
      </div>
      {error ? <Message tone="error">{error}</Message> : null}
      <ResourceState
        loading={query.isPending}
        error={query.error}
        onRetry={() => query.refetch()}
        empty={
          !rows.length
            ? "Geen lassen gevonden. Voeg een las toe of pas de filters aan."
            : undefined
        }
      >
        <div className="wi-table-wrap">
          <table className="wi-table">
            <thead>
              <tr>
                <th>Las</th>
                <th>Locatie / assemblage</th>
                <th>WPS / lasser</th>
                <th>Resultaat</th>
                <th>Laatst geïnspecteerd</th>
                <th>Acties</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice((page - 1) * 20, page * 20).map((weld) => (
                <tr key={String(weld.id)}>
                  <td>
                    <Link
                      to={`/projecten/${projectId}/lassen/${weld.id}/inspectie`}
                    >
                      {weldNumber(weld)}
                    </Link>
                    <small>
                      {String(weld.execution_class || "Klasse niet ingesteld")}
                    </small>
                  </td>
                  <td>
                    {String(weld.location || "—")}
                    <small>
                      {String(weld.assembly_name || weld.assembly_code || "")}
                    </small>
                  </td>
                  <td>
                    {String(weld.wps || weld.wps_code || "—")}
                    <small>
                      {String(
                        weld.welder_name ||
                          weld.welders ||
                          "Geen lasser gekoppeld",
                      )}
                    </small>
                  </td>
                  <td>
                    <InspectionStatus value={weldOutcome(weld)} />
                  </td>
                  <td>{dateTime(weld.inspected_at)}</td>
                  <td>
                    <div className="wi-actions">
                      <Link
                        to={`/projecten/${projectId}/lassen/${weld.id}/inspectie`}
                      >
                        {writable ? "Inspecteren" : "Inspectie bekijken"}
                      </Link>
                      {writable ? (
                        <>
                          <Link
                            to={`/projecten/${projectId}/lassen/${weld.id}/bewerken`}
                          >
                            Bewerken
                          </Link>
                          <Button
                            variant="ghost"
                            disabled={deleting || !writable}
                            onClick={() => setSelected(weld)}
                          >
                            Verwijderen
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="wi-pagination">
          <span>
            {rows.length} lassen · pagina {page} van {pages}
          </span>
          <div className="wi-actions">
            <Button
              variant="secondary"
              disabled={page === 1}
              onClick={() => {
                const next = new URLSearchParams(params);
                next.set("page", String(page - 1));
                setParams(next);
              }}
            >
              Vorige
            </Button>
            <Button
              variant="secondary"
              disabled={page === pages}
              onClick={() => {
                const next = new URLSearchParams(params);
                next.set("page", String(page + 1));
                setParams(next);
              }}
            >
              Volgende
            </Button>
          </div>
        </div>
      </ResourceState>
      <ConfirmDialog
        open={Boolean(selected)}
        title="Las verwijderen"
        description={`Las ${selected ? weldNumber(selected) : ""} en gekoppelde inspecties en foto’s worden verwijderd. Dit kan niet ongedaan worden gemaakt.`}
        confirmLabel={deleting ? "Verwijderen…" : "Las verwijderen"}
        danger
        onConfirm={remove}
        onClose={() => !deleting && setSelected(null)}
      />
    </MobilePageScaffold>
  );
}
