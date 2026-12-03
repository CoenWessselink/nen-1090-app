import { t, useLanguage } from '@/i18n';
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Modal } from "@/components/modal/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useAccess } from "@/hooks/useAccess";
import {
  getAvailableProjectSources,
  getProjectSources,
  linkProjectSource,
  unlinkProjectSource,
  type ProjectSource,
  type ProjectSourceKind,
} from "@/api/projectSources";
import { Message, ResourceState } from "@/features/mobile/WorkflowUI";
import { invalidateProjectWorkflow } from "@/features/mobile/workflowCache";
import { languageUrl } from '@/i18n/language';

const titles: Record<ProjectSourceKind, string> = {
  get wps() { return t("WPS / WPQR"); },
  get materials() { return t("Materialen"); },
  get welders() { return t("Lassers"); },
};
const label = (source: ProjectSource) =>
  [source.code, source.name || source.title].filter(Boolean).join(" · ") ||
  source.id;

export function ProjectSourceLinksModal({
  projectId,
  projectName,
  kind,
  onClose,
}: {
  projectId: string;
  projectName: string;
  kind: ProjectSourceKind;
  onClose: () => void;
}) {
  useLanguage();
  const writable = useAccess("projects.write");
  const cache = useQueryClient();
  const lock = useRef(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const library = useQuery({
    queryKey: ["project-source-library", kind],
    queryFn: () => getAvailableProjectSources(kind),
  });
  const linked = useQuery({
    queryKey: ["project", projectId, "selected", kind],
    queryFn: () => getProjectSources(projectId, kind),
  });
  const selectedIds = new Set((linked.data || []).map((source) => source.id));
  const byId = new Map(
    (library.data || []).map((source) => [source.id, source]),
  );
  for (const source of linked.data || [])
    if (!byId.has(source.id)) byId.set(source.id, source);
  const filtered = [...byId.values()].filter((source) =>
    [label(source), source.certificate_no, source.document_no]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 20));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * 20, currentPage * 20);
  async function change(source: ProjectSource, remove: boolean) {
    if (!writable || lock.current) return;
    lock.current = true;
    setBusy(source.id);
    setError("");
    setMessage("");
    try {
      if (remove) await unlinkProjectSource(projectId, kind, source.id);
      else await linkProjectSource(projectId, kind, source.id);
      await invalidateProjectWorkflow(cache, projectId);
      setMessage(
        t("{value0} is {value1}.", { value0: label(source), value1: remove ? "ontkoppeld" : t("aan dit project gekoppeld") }),
      );
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : t("De koppeling kon niet worden opgeslagen."),
      );
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title={t("{value0} koppelen", { value0: titles[kind] })}
    >
      <div className="wi-workflow-body wi-stack">
        <p>
          <strong>{projectName}</strong>{t(" · Kies de bronnen die bij dit project horen. De documenten en kwalificaties blijven in de bibliotheek bewaard.")}</p>
        {error ? <Message tone="error">{error}</Message> : null}
        {message ? <Message tone="success">{message}</Message> : null}
        <label className="wi-field">{t("Zoeken in ")}{titles[kind].toLowerCase()}
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={t("Code, naam of certificaatnummer")}
          />
        </label>
        <ResourceState
          loading={library.isPending || linked.isPending}
          error={library.error || linked.error}
          onRetry={() => {
            void library.refetch();
            void linked.refetch();
          }}
        >
          {library.data && linked.data ? (
            <>
              <div className="wi-table-wrap">
                <table className="wi-table">
                  <thead>
                    <tr>
                      <th>{t("Bron")}</th>
                      <th>{t("Projectkoppeling")}</th>
                      <th>{t("Actie")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((source) => {
                      const isLinked = selectedIds.has(source.id);
                      return (
                        <tr key={source.id}>
                          <td>
                            <strong>{label(source)}</strong>
                            {source.certificate_no || source.document_no ? (
                              <small>
                                {source.certificate_no || source.document_no}
                              </small>
                            ) : null}
                            {source.is_active === false ? (
                              <small>{t("Inactief in de bibliotheek")}</small>
                            ) : null}
                          </td>
                          <td>
                            <Badge tone={isLinked ? "success" : "neutral"}>
                              {isLinked ? t("Gekoppeld") : t("Niet gekoppeld")}
                            </Badge>
                          </td>
                          <td>
                            <Button
                              variant="secondary"
                              disabled={
                                !writable ||
                                Boolean(busy) ||
                                (!isLinked && source.is_active === false)
                              }
                              onClick={() => void change(source, isLinked)}
                            >
                              {busy === source.id
                                ? t("Opslaan…")
                                : isLinked
                                  ? t("Ontkoppelen")
                                  : t("Koppelen")}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {!visible.length ? (
                <Message>{t("Geen bronnen gevonden. Voeg de ontbrekende registratie eerst toe aan de bibliotheek.")}</Message>
              ) : null}
              <div className="wi-pagination">
                <span>
                  {filtered.length}{t(" bronnen · ")}{selectedIds.size}{t(" gekoppeld")}</span>
                <div className="wi-actions">
                  <Button
                    variant="secondary"
                    disabled={currentPage === 1 || Boolean(busy)}
                    onClick={() => setPage(currentPage - 1)}
                  >{t("Vorige")}</Button>
                  <span>
                    {currentPage} / {pages}
                  </span>
                  <Button
                    variant="secondary"
                    disabled={currentPage >= pages || Boolean(busy)}
                    onClick={() => setPage(currentPage + 1)}
                  >{t("Volgende")}</Button>
                </div>
              </div>
            </>
          ) : null}
        </ResourceState>
        <p className="wi-muted">{t("Een gewijzigde projectkoppeling vraagt een nieuwe beoordeling van het dossier. Een vrijgave blijft bij de eerder beoordeelde bronversie bewaard.")}</p>
        <div className="wi-actions">
          <Button onClick={onClose} disabled={Boolean(busy)}>{t("Gereed")}</Button>
          <Link to={languageUrl(`/settings-v2?section=${kind}`)}>{t("Bibliotheek beheren")}</Link>
        </div>
      </div>
    </Modal>
  );
}
