import { t, useLanguage } from "@/i18n";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { getReports } from "@/api/reports";
import { getProjects, parseProjectListSummary } from "@/api/projects";
import { downloadUrlAsObjectUrl } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/modal/Modal";
import { useAccess } from "@/hooks/useAccess";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type { ReportItem } from "@/types/domain";
import { MobilePageScaffold } from "./MobilePageScaffold";
import { Message, ResourceState, dateTime, useSupportReadScope } from "./WorkflowUI";
import { reviewStatusLabel } from "./workflowModel";

export function MobileRapportagePage() {
  useLanguage();
  const support = useSupportReadScope();
  const readable = useAccess("projects.read");
  if (support || !readable)
    return (
      <MobilePageScaffold title={t("Rapportarchief")} backTo="/dashboard">
        <Message>{support
          ? t("Rapportexports vallen buiten deze meekijksessie. Open een project om de inspecties en dossierbeoordeling te bekijken.")
          : t("Geen toegang")}</Message>
      </MobilePageScaffold>
    );
  return <Reports />;
}

function exportLabel(row: ReportItem) {
  switch (row.type) {
    case "pdf": return t("PDF-rapport");
    case "excel": return t("Excel-bestand");
    case "zip": return t("ZIP-archief");
    default: return row.title || t("Export");
  }
}

function exportStatus(status: string | undefined, available: boolean) {
  switch (status) {
    case "completed": return available ? t("Export gereed") : t("Bestand niet beschikbaar");
    case "queued":
    case "pending": return t("In wachtrij");
    case "running": return t("Export wordt gemaakt");
    case "retrying": return t("Nieuwe poging");
    case "failed": return t("Export mislukt");
    case "cancelled": return t("Geannuleerd");
    default: return t("Exportstatus ontbreekt");
  }
}

function ReportRow({ row, reviewer }: { row: ReportItem; reviewer: boolean }) {
  useLanguage();
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const current = row.type === "project_summary";
  const project = row.project_id ? `/projecten/${encodeURIComponent(row.project_id)}` : "";
  // Legacy project rows used Project.status. A release must have a current,
  // revision-bound dossier decision, never just a matching string.
  const dossier = current ? parseProjectListSummary(row.summary)?.dossier : undefined;
  const status = dossier?.status;
  const language = typeof row.language === "string" ? row.language.toUpperCase() : "";
  const completed = !current && row.status === "completed";
  const url = completed ? row.download_url || row.pdf_url : undefined;
  const available = !!url && /^\/api\/v1\/exports\/[\w-]+\/download$/.test(url);
  const storedName = typeof row.file_name === "string" ? row.file_name : "";
  const recorded = typeof row.revision === "string" && row.revision && row.report_status;
  const date = current ? row.updated_at : row.completed_at;

  async function download() {
    if (!available || !url || downloading) return;
    setError("");
    setDownloading(true);
    try {
      const file = await downloadUrlAsObjectUrl(url);
      const anchor = document.createElement("a");
      anchor.href = file.url;
      const extension = row.type === "excel" ? "xlsx" : row.type === "zip" ? "zip" : "pdf";
      anchor.download = file.filename || storedName || `${row.id}.${extension}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(file.url), 60_000);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : t("Download mislukt."));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <tr>
      <td data-label={t("Rapport")}>
        <strong>{current ? t("Actueel dossier") : exportLabel(row)}</strong>
        {completed && <small>{[t("Momentopname"), language].filter(Boolean).join(" · ")}</small>}
        {storedName && <small style={{ overflowWrap: "anywhere" }}>{storedName}</small>}
      </td>
      <td data-label={t("Project")}>
        {row.projectnummer && <strong>{row.projectnummer}</strong>}
        {row.project_name ? <small>{row.project_name}</small> : !row.projectnummer && t("Project onbekend")}
      </td>
      <td data-label={t("Datum")}>
        {dateTime(date || row.created_at)}
        <small>{current ? t("Project gewijzigd") : completed ? t("Aangemaakt") : t("Aangevraagd")}</small>
      </td>
      <td data-label={t("Status")}>
        {current ? (
          <Badge tone={status === "released" ? "success" : "neutral"}>
            {status ? reviewStatusLabel(status) : t("Dossierstatus niet bevestigd")}
          </Badge>
        ) : (
          <>
            <Badge tone={row.status === "failed" ? "danger" : "neutral"}>
              {exportStatus(row.status, available)}
            </Badge>
            {completed && row.type === "pdf" && (
              <small>{recorded === "released" ? t("Vrijgegeven bij export")
                : recorded === "draft" ? t("Concept bij export")
                : t("Zie PDF voor de vrijgavestatus")}</small>
            )}
          </>
        )}
      </td>
      <td data-label={t("Acties")}>
        <div className="wi-actions">
          {current && project && (
            <>
              <Link to={`${project}/ce-report`}>{t("Actueel voorbeeld")}</Link>
              <Link to={`${project}/ce-v2?tab=review`}>
                {reviewer && status !== "released" ? t("Beoordelen") : t("Dossier bekijken")}
              </Link>
            </>
          )}
          {available && (
            <Button variant="ghost" onClick={download} disabled={downloading}>
              {downloading ? t("Rapport ophalen…") : t("Opgeslagen bestand")}
            </Button>
          )}
          {project && <Link to={`${project}/overzicht`}>{t("Project")}</Link>}
        </div>
        {error && <Message tone="error">{error}</Message>}
      </td>
    </tr>
  );
}

function Reports() {
  useLanguage();
  const writable = useAccess("projects.write");
  const reviewer = useAccess("dossier.review");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState("all");
  const [open, setOpen] = useState(false);
  const term = useDebouncedValue(search.trim());
  const waiting = search.trim() !== term;
  const reports = useQuery({
    queryKey: ["reports", scope, page, term],
    queryFn: () => getReports({ page, limit: 25, search: term, scope }),
    enabled: !waiting,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const rows = reports.data?.items || [];
  const loading = waiting || reports.isPending || reports.isFetching;
  const filters = [
    ["all", t("Alle resultaten")],
    ["projects", t("Actuele dossiers")],
    ["exports", t("Exports")],
  ];
  return (
    <MobilePageScaffold
      title={t("Rapportarchief")}
      subtitle={t("De dossierstatus geldt voor de huidige versie. Een opgeslagen bestand toont de situatie bij export.")}
      rightSlot={writable || reviewer ? (
        <Button onClick={() => setOpen(true)}>{t("Projectrapport openen")}</Button>
      ) : null}
    >
      <label className="wi-field">{t("Rapport zoeken")}
        <Input
          type="search" value={search}
          placeholder={t("Projectnummer, naam of bestandstype")}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </label>
      <div className="wi-actions" role="group" aria-label={t("Rapporten filteren")}>
        {filters.map(([key, label]) => (
          <Button
            key={key}
            aria-pressed={scope === key}
            variant={scope === key ? "primary" : "secondary"}
            onClick={() => { setScope(key); setPage(1); }}
          >{label}</Button>
        ))}
      </div>
      <ResourceState
        loading={loading}
        error={reports.error}
        onRetry={() => reports.refetch()}
        empty={!rows.length ? t("Geen rapporten voor deze zoekopdracht.") : undefined}
      >
        {rows.length > 0 && (
          <div className="wi-table-wrap wi-records" role="region" tabIndex={0} aria-label={t("Rapportarchief")}>
            <table className="wi-table">
              <thead>
                <tr>
                  <th scope="col">{t("Rapport")}</th>
                  <th scope="col">{t("Project")}</th>
                  <th scope="col">{t("Datum")}</th>
                  <th scope="col">{t("Status")}</th>
                  <th scope="col">{t("Acties")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => <ReportRow key={row.id} row={row} reviewer={reviewer} />)}
              </tbody>
            </table>
          </div>
        )}
      </ResourceState>
      {!loading && !reports.error && (page > 1 || (reports.data?.total || 0) > 25) && (
        <div className="wi-pagination">
          <span>{reports.data?.total}{t(" rapporten · pagina ")}{page}</span>
          <div className="wi-actions">
            <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>{t("Vorige")}</Button>
            <Button variant="secondary" disabled={page * 25 >= (reports.data?.total || 0)} onClick={() => setPage(page + 1)}>{t("Volgende")}</Button>
          </div>
        </div>
      )}
      {open && (writable || reviewer) && <ProjectDialog onClose={() => setOpen(false)} />}
    </MobilePageScaffold>
  );
}

function ProjectDialog({ onClose }: { onClose: () => void }) {
  useLanguage();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(1);
  const term = useDebouncedValue(search.trim());
  const waiting = term !== search.trim();
  const projects = useQuery({
    queryKey: ["report-project-picker", page, term],
    queryFn: ({ signal }) => getProjects({ search: term, page, limit: 100 }, signal),
    enabled: !waiting,
    staleTime: 0,
  });
  // Only an explicit choice in this exact, successfully loaded page is valid.
  const loading = waiting || projects.isPending || projects.isFetching;
  const items = !loading && projects.isSuccess ? projects.data.items : [];
  const choice = items.find((item) => selected && String(item.id) === selected);
  const pages = Math.ceil((projects.data?.total || 0) / (projects.data?.limit || 100));
  function changePage(next: number) {
    setSelected("");
    setPage(next);
  }
  return (
    <Modal open onClose={onClose} title={t("Projectrapport openen")}>
      <div className="wi-workflow-body">
        <p>{t("Kies een project om de open punten, het rapport en de vrijgave bij elkaar te bekijken.")}</p>
        <label className="wi-field">{t("Project zoeken")}
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); changePage(1); }}
          />
        </label>
        <ResourceState
          loading={loading}
          error={projects.error}
          onRetry={() => projects.refetch()}
          empty={!items.length ? t("Geen projecten gevonden.") : undefined}
        >
          {items.length > 0 && (
            <label className="wi-field">{t("Project")}
              <select value={choice ? selected : ""} onChange={(e) => setSelected(e.target.value)}>
                <option value="">{t("Kies een project")}</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {[item.projectnummer || item.code || item.project_number, item.name].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(page > 1 || pages > 1) && (
            <div className="wi-actions">
              <Button variant="secondary" disabled={page === 1} onClick={() => changePage(page - 1)}>{t("Vorige")}</Button>
              <span>{t("Pagina {value0} van {value1}", { value0: page, value1: pages })}</span>
              <Button variant="secondary" disabled={page >= pages} onClick={() => changePage(page + 1)}>{t("Volgende")}</Button>
            </div>
          )}
        </ResourceState>
        <div className="wi-actions">
          <Button variant="secondary" onClick={onClose}>{t("Annuleren")}</Button>
          <Button
            disabled={!choice}
            onClick={() => {
              if (choice) navigate(`/projecten/${encodeURIComponent(choice.id)}/ce-v2?tab=review`);
            }}
          >{t("Rapportage openen")}</Button>
        </div>
      </div>
    </Modal>
  );
}
