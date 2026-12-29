import { t, useLanguage } from '@/i18n';
import { invalidateProjectWorkflow } from "@/features/mobile/workflowCache";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  createProjectDocument,
  downloadDocument,
  getProjectDocuments,
} from "@/api/documents";
import { getProject } from "@/api/projects";
import { getCeDocuments } from "@/api/ce";
import { useAccess } from "@/hooks/useAccess";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/modal/Modal";
import { documentEvidence } from "@/features/ce-dossier/reportEvidence";
import { MobilePageScaffold } from "./MobilePageScaffold";
import {
  Message,
  ProjectTabs,
  ResourceState,
  dateTime,
  fileLabel,
  useSupportReadScope,
} from "./WorkflowUI";
import { UploadQueuePanel } from "./UploadQueuePanel";
import { useUploadQueue } from "./uploadQueue";

type Row = Record<string, unknown>;
const rowsOf = (value: unknown): Row[] =>
  Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as Row).items)
      ? ((value as Row).items as Row[])
      : [];
export function MobileDocumentsPage() {
  useLanguage();
  const { projectId = "" } = useParams();
  const support = useSupportReadScope();
  if (support)
    return (
      <MobilePageScaffold
        title={t("Documenten")}
        backTo={`/projecten/${projectId}/overzicht`}
      >
        <ProjectTabs projectId={projectId} active="documenten" />
        <Message>{t("Documenten vallen buiten deze meekijksessie. Je kunt de projectgegevens en inspecties bekijken.")}</Message>
      </MobilePageScaffold>
    );
  return <ProjectDocuments key={projectId} projectId={projectId} />;
}
function ProjectDocuments({ projectId }: { projectId: string }) {
  useLanguage();
  const cache = useQueryClient();
  const writable = useAccess("documents.write");
  const lock = useRef(false);
  const uploads = useUploadQueue();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryPage, setLibraryPage] = useState(1);
  const [librarySearch, setLibrarySearch] = useState("");
  const [selected, setSelected] = useState<Map<string, Row>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [kind, setKind] = useState("document");
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => getProject(projectId),
  });
  const documents = useQuery({
    queryKey: ["project-documents", projectId, page],
    queryFn: () => getProjectDocuments(projectId, { page, limit: 25 }),
  });
  const library = useQuery({
    queryKey: ["document-library", libraryPage, librarySearch],
    queryFn: () =>
      getCeDocuments({ page: libraryPage, limit: 25, search: librarySearch }),
    enabled: libraryOpen,
  });
  const rows = rowsOf(documents.data);
  const visible = rows.filter((item) =>
    fileLabel(item).toLowerCase().includes(search.toLowerCase()),
  );
  const total = documents.data?.total ?? rows.length;
  async function upload() {
    if (!writable || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const done = await uploads.run((file) => {
        const body = new FormData();
        body.append("file", file);
        body.append("title", file.name);
        body.append("document_type", kind);
        return createProjectDocument(projectId, body);
      });
      await invalidateProjectWorkflow(cache, projectId);
      if (done) setSuccess(t("Alle geselecteerde documenten zijn opgeslagen."));
      else
        setError(
          t("Niet alle bestanden zijn opgeslagen. Herhaal de mislukte uploads hieronder."),
        );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function link() {
    if (!writable || lock.current || !selected.size) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const pending = new Map(selected);
    let count = 0;
    try {
      for (const [id, row] of selected) {
        await createProjectDocument(projectId, {
          document_id: id,
          title: fileLabel(row),
          source: "library",
        });
        pending.delete(id);
        setSelected(new Map(pending));
        count++;
      }
      setLibraryOpen(false);
      setSuccess(t("{value0} documenten gekoppeld aan dit project.", { value0: count }));
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("Koppelen mislukt. De resterende selectie blijft behouden."),
      );
    } finally {
      await invalidateProjectWorkflow(cache, projectId);
      lock.current = false;
      setBusy(false);
    }
  }
  async function download(row: Row) {
    setError("");
    try {
      const blob = await downloadDocument(String(row.id));
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileLabel(row);
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Download mislukt."));
    }
  }
  return (
    <MobilePageScaffold
      title={t("Documenten")}
      subtitle={String(project.data?.name || t("Documenten bij het project"))}
      backTo={`/projecten/${projectId}/overzicht`}
      rightSlot={
        writable ? (
          <Button
            variant="secondary"
            disabled={!writable}
            onClick={() => setLibraryOpen(true)}
          >{t("Uit bibliotheek koppelen")}</Button>
        ) : null
      }
    >
      <ProjectTabs projectId={projectId} active="documenten" />
      {error ? <Message tone="error">{error}</Message> : null}
      {success ? <Message tone="success">{success}</Message> : null}
      {writable ? (
        <Card>
          <div className="wi-toolbar">
            <label className="wi-field">{t("Documenttype")}<select
                value={kind}
                disabled={busy || uploads.pending > 0}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="document">{t("Overig document")}</option>
                <option value="drawing">{t("Tekening")}</option>
                <option value="material_certificate">{t("Materiaalcertificaat")}</option>
                <option value="wps">{t("WPS")}</option>
                <option value="wpqr">{t("WPQR")}</option>
                <option value="welder_certificate">{t("Lassercertificaat")}</option>
                <option value="inspection_report">{t("Inspectierapport")}</option>
              </select>
            </label>
            <div>
              <Button
                disabled={!writable || busy || !uploads.pending}
                onClick={upload}
              >
                {busy
                  ? t("Uploaden…")
                  : uploads.entries.some((item) => item.state === "failed")
                    ? t("Mislukte uploads hervatten")
                    : t("Geselecteerde bestanden uploaden")}
              </Button>
            </div>
          </div>
          <UploadQueuePanel
            entries={uploads.entries}
            onAdd={uploads.add}
            onRemove={uploads.remove}
            busy={busy || !writable}
          />
        </Card>
      ) : null}
      <label className="wi-field">{t("Zoeken op deze pagina")}<Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("Bestandsnaam")}
        />
      </label>
      <ResourceState
        loading={documents.isPending}
        error={documents.error}
        onRetry={() => documents.refetch()}
        empty={
          !visible.length
            ? t("Geen documenten op deze pagina gevonden.")
            : undefined
        }
      >
        <div className="wi-table-wrap wi-records" role="region" tabIndex={0} aria-label={t("Documenten")}>
          <table className="wi-table">
            <thead>
              <tr>
                <th scope="col">{t("Document")}</th>
                <th scope="col">{t("Type / versie")}</th>
                <th scope="col">{t("Beoordeling")}</th>
                <th scope="col">{t("Gewijzigd")}</th>
                <th scope="col">{t("Acties")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const evidence = documentEvidence(row);
                return (
                  <tr key={String(row.id)}>
                    <td data-label={t("Document")}>
                      <Link
                        to={`/projecten/${projectId}/documenten/${row.id}/viewer`}
                      >
                        {fileLabel(row)}
                      </Link>
                      <small>
                        {row.size_bytes
                          ? t("{value0} kB", { value0: Math.ceil(Number(row.size_bytes) / 1024) })
                          : t("Grootte onbekend")}
                      </small>
                    </td>
                    <td data-label={t("Type / versie")}>
                      {String(row.document_type || row.type || t("Document"))}
                      <small>
                        {row.version || row.revision
                          ? t("Versie {value0}", { value0: String(row.version || row.revision) })
                          : t("Versie niet vastgelegd")}
                      </small>
                    </td>
                    <td data-label={t("Beoordeling")}>
                      <Badge
                        tone={
                          evidence.verified
                            ? "success"
                            : evidence.tone === "red"
                              ? "danger"
                              : "neutral"
                        }
                      >
                        {evidence.label}
                      </Badge>
                    </td>
                    <td data-label={t("Gewijzigd")}>
                      {dateTime(
                        row.updated_at || row.uploaded_at || row.created_at,
                      )}
                    </td>
                    <td data-label={t("Acties")}>
                      <div className="wi-actions">
                        <Link
                          to={`/projecten/${projectId}/documenten/${row.id}/viewer`}
                        >{t("Bekijken")}</Link>
                        <Button variant="ghost" onClick={() => download(row)}>{t("Downloaden")}</Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ResourceState>
      <div className="wi-pagination">
        <span>
          {total}{t(" documenten · pagina ")}{page}
        </span>
        <div className="wi-actions">
          <Button
            variant="secondary"
            disabled={page === 1}
            onClick={() => setPage((value) => value - 1)}
          >{t("Vorige")}</Button>
          <Button
            variant="secondary"
            disabled={page * 25 >= total}
            onClick={() => setPage((value) => value + 1)}
          >{t("Volgende")}</Button>
        </div>
      </div>
      <Modal
        open={libraryOpen}
        onClose={() => !busy && setLibraryOpen(false)}
        title={t("Documenten uit bibliotheek")}
        size="large"
      >
        <div className="wi-workflow-body">
          <p>{t("Koppel bestaande documenten aan")}{" "}
            {String(project.data?.name || t("dit project"))}.
          </p>
          {error ? <Message tone="error">{error}</Message> : null}
          <label className="wi-field">{t("Zoeken in de bibliotheek")}<Input
              value={librarySearch}
              onChange={(e) => {
                setLibrarySearch(e.target.value);
                setLibraryPage(1);
              }}
            />
          </label>
          <ResourceState
            loading={library.isPending}
            error={library.error}
            onRetry={() => library.refetch()}
            empty={
              !rowsOf(library.data).length
                ? t("Geen documenten beschikbaar.")
                : undefined
            }
          >
            <div className="wi-table-wrap wi-records" role="region" tabIndex={0} aria-label={t("Uit bibliotheek koppelen")}>
              <table className="wi-table">
                <thead>
                  <tr>
                    <th scope="col">{t("Selectie")}</th>
                    <th scope="col">{t("Document")}</th>
                    <th scope="col">{t("Type")}</th>
                    <th scope="col">{t("Versie")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rowsOf(library.data).map((row) => {
                    const id = String(row.id);
                    const linked = rows.some((item) => String(item.id) === id);
                    return (
                      <tr key={id}>
                        <td data-label={t("Selectie")}>
                          <input
                            type="checkbox"
                            aria-label={t("{value0} selecteren", { value0: fileLabel(row) })}
                            disabled={linked || busy}
                            checked={selected.has(id)}
                            onChange={(e) =>
                              setSelected((current) => {
                                const next = new Map(current);
                                if (e.target.checked) next.set(id, row);
                                else next.delete(id);
                                return next;
                              })
                            }
                          />
                        </td>
                        <td data-label={t("Document")}>
                          {fileLabel(row)}
                          {linked ? <small>{t("Al gekoppeld")}</small> : null}
                        </td>
                        <td data-label={t("Type")}>{String(row.document_type || row.type || "—")}</td>
                        <td data-label={t("Versie")}>
                          {String(row.version || row.revision || t("Onbekend"))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </ResourceState>
          <div className="wi-pagination">
            <Button
              variant="secondary"
              disabled={libraryPage === 1}
              onClick={() => setLibraryPage((value) => value - 1)}
            >{t("Vorige")}</Button>
            <span>{t("Pagina ")}{libraryPage}</span>
            <Button
              variant="secondary"
              disabled={
                libraryPage * 25 >=
                Number(library.data?.total || rowsOf(library.data).length)
              }
              onClick={() => setLibraryPage((value) => value + 1)}
            >{t("Volgende")}</Button>
          </div>
          <div className="wi-actions">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setLibraryOpen(false)}
            >{t("Annuleren")}</Button>
            <Button
              disabled={!writable || busy || !selected.size}
              onClick={link}
            >
              {busy ? t("Koppelen…") : t("{value0} documenten koppelen", { value0: selected.size })}
            </Button>
          </div>
        </div>
      </Modal>
    </MobilePageScaffold>
  );
}
