import { t, useLanguage } from '@/i18n';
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
  useLanguage();
  const support = useSupportReadScope();
  if (support)
    return (
      <MobilePageScaffold title={t("Rapportarchief")} backTo="/dashboard">
        <Message>{t("Rapportexports vallen buiten deze meekijksessie. Open een project om de inspecties en dossierbeoordeling te bekijken.")}</Message>
      </MobilePageScaffold>
    );
  return <Reports />;
}
function Reports() {
  useLanguage();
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
      title={t("Rapportarchief")}
      subtitle={t("Opgeslagen rapporten. Nieuwe rapportages rond je af binnen het project.")}
      rightSlot={
        writable ? (
          <Button onClick={() => setOpen(true)}>{t("Projectrapport openen")}</Button>
        ) : null
      }
    >
      <label className="wi-field">{t("Rapport zoeken")}<Input
          type="search" value={search}
          placeholder={t("Project, rapportnaam of type")}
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
          !rows.length ? (search.trim() ? t("Geen rapporten voor deze zoekopdracht.") : t("Nog geen opgeslagen rapporten gevonden.")) : undefined
        }
      >
        <div className="wi-table-wrap wi-records" role="region" tabIndex={0} aria-label={t("Rapportarchief")}>
          <table className="wi-table">
            <thead>
              <tr>
                <th scope="col">{t("Rapport")}</th>
                <th scope="col">{t("Project")}</th>
                <th scope="col">{t("Aangemaakt")}</th>
                <th scope="col">{t("Status")}</th>
                <th scope="col">{t("Acties")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={String(row.id)}>
                  <td data-label={t("Rapport")}>
                    <strong>{String(row.title || t("Rapport"))}</strong>
                    <small>{String(row.type || "CE-rapport")}</small>
                  </td>
                  <td data-label={t("Project")}>
                    {String(
                      row.project_name || row.project_id || t("Project onbekend"),
                    )}
                  </td>
                  <td data-label={t("Aangemaakt")}>{dateTime(row.created_at)}</td>
                  <td data-label={t("Status")}>
                    <Badge
                      tone={row.status === "released" ? "success" : "neutral"}
                    >
                      {reviewStatusLabel(row.status)}
                    </Badge>
                  </td>
                  <td data-label={t("Acties")}>
                    <div className="wi-actions">
                      {row.project_id ? (
                        <>
                          <Link to={`/projecten/${row.project_id}/ce-report`}>{t("Actueel voorbeeld")}</Link>
                          <Link
                            to={`/projecten/${row.project_id}/ce-v2?tab=review`}
                          >{t("Beoordelen")}</Link>
                          <Link to={`/projecten/${row.project_id}/overzicht`}>{t("Project")}</Link>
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
                                  : t("Download mislukt."),
                              );
                            }
                          }}
                        >{t("Opgeslagen bestand")}</Button>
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
          {reports.data?.total ?? t("Onbekend")}{t(" rapporten · pagina ")}{page}
        </span>
        <div className="wi-actions">
          <Button
            variant="secondary"
            disabled={page === 1}
            onClick={() => setPage((value) => value - 1)}
          >{t("Vorige")}</Button>
          <Button
            variant="secondary"
            disabled={page * 25 >= (reports.data?.total || 0)}
            onClick={() => setPage((value) => value + 1)}
          >{t("Volgende")}</Button>
        </div>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={t("Projectrapport openen")}>
        <div className="wi-workflow-body">
          <p>{t("Kies een project om de open punten, het rapport en de vrijgave bij elkaar te bekijken.")}</p>
          <label className="wi-field">{t("Project zoeken")}<Input
              value={projectSearch}
              onChange={(e) => setProjectSearch(e.target.value)}
            />
          </label>
          <ResourceState
            loading={projects.isPending}
            error={projects.error}
            onRetry={() => projects.refetch()}
          >
            <label className="wi-field">{t("Project")}<select
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                <option value="">{t("Kies een project")}</option>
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
            <Button variant="secondary" onClick={() => setOpen(false)}>{t("Annuleren")}</Button>
            <Button
              disabled={!selected}
              onClick={() =>
                navigate(`/projecten/${selected}/ce-v2?tab=review`)
              }
            >{t("Rapportage openen")}</Button>
          </div>
        </div>
      </Modal>
    </MobilePageScaffold>
  );
}
