import { t, useLanguage } from '@/i18n';
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAssembly } from "@/api/assemblies";
import { useAccess } from "@/hooks/useAccess";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Plus, Pencil, Trash2 } from "lucide-react";
import {
  getProject,
  getProjectAssemblies,
  getProjectWelds,
  deleteProject,
} from "@/api/projects";
import { fetchCeAggregate } from "@/api/ceAggregateApi";
import { getDossierReview } from "@/api/workflow";
import { inspectionOutcomeForWeld } from "@/features/ce-dossier/reportEvidence";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/confirm-dialog/ConfirmDialog";
import { MobilePageScaffold } from "./MobilePageScaffold";
import {
  ActionLink,
  DetailList,
  InspectionStatus,
  Message,
  Metric,
  ProjectTabs,
  ResourceState,
  useSupportReadScope,
} from "./WorkflowUI";
import {
  projectClient,
  projectCode,
  projectTitle,
  projectExecutionClass,
  weldNumber,
} from "./mobile-utils";
import { reviewStatusLabel } from "./workflowModel";
import type { Weld } from "@/types/domain";

export function MobileProject360Page() {
  useLanguage();
  const writable = useAccess("projects.write");
  const canCreateWeld = useAccess("welds.write");
  const support = useSupportReadScope();
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assemblyPage, setAssemblyPage] = useState(1);
  const assemblyId = new URLSearchParams(location.search).get("assembly") || "";
  const focusedAssembly = useQuery({
    queryKey: ["assembly", projectId, assemblyId],
    queryFn: () => getAssembly(projectId, assemblyId),
    enabled: Boolean(assemblyId) && !support,
  });
  useEffect(() => {
    if (focusedAssembly.data)
      document
        .getElementById("onderdelen")
        ?.scrollIntoView?.({ block: "center" });
  }, [focusedAssembly.data]);
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => getProject(projectId),
  });
  const aggregate = useQuery({
    queryKey: ["project", projectId, "aggregate"],
    queryFn: () => fetchCeAggregate(projectId),
    enabled: !support,
  });
  const supportWelds = useQuery({
    queryKey: ["project-welds", projectId],
    queryFn: () => getProjectWelds(projectId),
    enabled: support,
  });
  const review = useQuery({
    queryKey: ["project", projectId, "review"],
    queryFn: () => getDossierReview(projectId),
  });
  const assemblies = useQuery({
    queryKey: ["project", projectId, "assemblies", assemblyPage],
    queryFn: () =>
      getProjectAssemblies(projectId, { page: assemblyPage, limit: 20 }),
  });
  const welds = aggregate.data?.welds || [];
  const inspections = aggregate.data?.inspections || [];
  const assessed = welds.filter((w) =>
    ["conform", "not_conform", "not_applicable"].includes(
      inspectionOutcomeForWeld(w, inspections),
    ),
  ).length;
  const attention = welds
    .filter((w) => inspectionOutcomeForWeld(w, inspections) !== "conform")
    .slice(0, 5);
  const requirements = review.data?.requirements;
  const base = `/projecten/${projectId}`;
  async function remove() {
    if (!writable || deleting) return;
    setDeleting(true);
    try {
      await deleteProject(projectId);
      navigate("/projecten", { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Project verwijderen mislukt."));
    } finally {
      setDeleting(false);
    }
  }
  return (
    <MobilePageScaffold
      title={
        project.data
          ? t("{value0} · {value1}", { value0: projectCode(project.data), value1: projectTitle(project.data) })
          : t("Projectoverzicht")
      }
      subtitle={t("Projectcontext blijft zichtbaar bij iedere vervolgstap.")}
      backTo={
        typeof location.state?.returnTo === "string"
          ? location.state.returnTo
          : "/projecten"
      }
      rightSlot={
        <>
          {writable ? (
            <Button
              variant="secondary"
              onClick={() => navigate(`${base}/bewerken`)}
            >
              <Pencil size={16} />{t(" Bewerken")}</Button>
          ) : null}
          {canCreateWeld ? (
            <Button onClick={() => navigate(`${base}/lassen/nieuw`)}>
              <Plus size={16} />{t(" Las toevoegen")}</Button>
          ) : null}
        </>
      }
    >
      <ProjectTabs projectId={projectId} active="overzicht" />
      <ResourceState
        loading={project.isPending}
        error={project.error}
        onRetry={() => void project.refetch()}
      />
      {error ? <Message tone="error">{error}</Message> : null}
      {project.data ? (
        <>
          <div className="wi-grid-3">
            <Metric
              label={support ? t("Geregistreerde lassen") : t("Lassen gecontroleerd")}
              value={
                support
                  ? supportWelds.data?.total
                  : aggregate.data
                    ? `${assessed} / ${welds.length}`
                    : undefined
              }
              note={
                support
                  ? t("Open een inspectie voor de beoordeling")
                  : aggregate.isError
                    ? t("Bron niet geladen")
                    : t("Expliciet beoordeelde controles")
              }
            />
            <Metric
              label={t("Dossieronderdelen")}
              value={
                requirements
                  ? `${requirements.filter((r) => r.satisfied).length} / ${requirements.length}`
                  : undefined
              }
              note={
                review.isError ? t("Bron niet geladen") : t("Aanwezige onderbouwing")
              }
            />
            <Metric
              label={t("Formele vrijgave")}
              value={
                review.data ? reviewStatusLabel(review.data.status) : undefined
              }
              note={
                review.data?.release
                  ? t("Vrijgave geregistreerd")
                  : t("Beoordeling blijft afzonderlijk")
              }
            />
          </div>
          <div className="wi-split">
            <div className="wi-stack">
              <h2>{t("Eerstvolgende actie")}</h2>
              {support ? (
                <ActionLink
                  to={`${base}/lassen`}
                  title={t("Lassen en inspecties bekijken")}
                  detail={t("Registraties binnen deze meekijksessie")}
                />
              ) : null}
              <ResourceState
                error={aggregate.error}
                onRetry={() => void aggregate.refetch()}
              />
              {attention.length ? (
                <div className="wi-table-wrap">
                  <table className="wi-table">
                    <thead>
                      <tr>
                        <th>{t("Onderdeel")}</th>
                        <th>{t("Volgende stap")}</th>
                        <th>{t("Status")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attention.map((weld) => (
                        <tr key={String(weld.id)}>
                          <td>
                            <Link to={`${base}/lassen/${weld.id}/inspectie`}>
                              {weldNumber(weld as Weld)}
                            </Link>
                          </td>
                          <td>
                            <Link to={`${base}/lassen/${weld.id}/inspectie`}>{t("Inspectie openen")}</Link>
                          </td>
                          <td>
                            <InspectionStatus
                              value={inspectionOutcomeForWeld(
                                weld,
                                inspections,
                              )}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : aggregate.data ? (
                <Message>
                  {welds.length
                    ? t("De geladen lassen zijn beoordeeld. Controleer het dossier voor de volgende stap.")
                    : t("Voeg de eerste las toe om het inspectiewerk te starten.")}
                </Message>
              ) : null}
              <ResourceState
                error={review.error}
                onRetry={() => void review.refetch()}
              />
              {review.data?.blockers.length ? (
                <Card className="wi-panel">
                  <h3>{t("Open dossierpunten")}</h3>
                  <div className="wi-action-list">
                    {review.data.blockers.slice(0, 4).map((b, index) => (
                      <ActionLink
                        key={`${b.code}-${index}`}
                        to={`${base}/ce-v2`}
                        title={b.message}
                        detail={b.section}
                      />
                    ))}
                  </div>
                </Card>
              ) : null}
            </div>
            <Card className="wi-panel">
              <h2>{t("Projectgegevens")}</h2>
              <DetailList
                items={[
                  [t("Opdrachtgever"), projectClient(project.data)],
                  [t("Uitvoeringsklasse"), projectExecutionClass(project.data)],
                  [t("Projectnummer"), projectCode(project.data)],
                  [t("Lascoördinator"), project.data.coordinator_name],
                ]}
              />
              <div className="wi-action-list" style={{ marginTop: 24 }}>
                {!support ? (
                  <ActionLink to={`${base}/documenten`} title={t("Documenten")} />
                ) : null}
                <ActionLink to={`${base}/ce-v2`} title={t("CE-dossier")} />
                {!support ? (
                  <ActionLink
                    to={`${base}/ce-report`}
                    title={t("Rapportvoorbeeld")}
                    detail={t("Concept totdat vrijgave is geregistreerd")}
                  />
                ) : null}
                <ActionLink to={`${base}/historie`} title={t("Historie")} />
              </div>
            </Card>
          </div>
          <section id="onderdelen">
            <Card className="wi-panel">
              <div
                className="wi-actions"
                style={{ justifyContent: "space-between", marginBottom: 16 }}
              >
                <h2>{t("Onderdelen / assemblies")}</h2>
                {writable ? (
                  <Button
                    variant="secondary"
                    onClick={() => navigate(`${base}/assemblies/nieuw`)}
                  >
                    <Plus size={16} />{t(" Onderdeel toevoegen")}</Button>
                ) : null}
              </div>
              {assemblyId && !support ? (
                <>
                  <ResourceState
                    loading={focusedAssembly.isPending}
                    error={focusedAssembly.error}
                    onRetry={() => void focusedAssembly.refetch()}
                  />
                  {focusedAssembly.data ? (
                    <Message>{t("Geselecteerd onderdeel:")}{" "}
                      <strong>
                        {String(
                          focusedAssembly.data.code ||
                            focusedAssembly.data.name ||
                            assemblyId,
                        )}
                      </strong>{" "}
                      ·{" "}
                      <Link to={`${base}/lassen?assembly=${assemblyId}`}>{t("Lassen van dit onderdeel bekijken")}</Link>
                    </Message>
                  ) : null}
                </>
              ) : null}
              <ResourceState
                loading={assemblies.isPending}
                error={assemblies.error}
                onRetry={() => void assemblies.refetch()}
              />
              {assemblies.data?.items.length ? (
                <>
                  <div className="wi-table-wrap">
                    <table className="wi-table">
                      <thead>
                        <tr>
                          <th>{t("Code")}</th>
                          <th>{t("Naam")}</th>
                          <th>{t("Tekening / revisie")}</th>
                          <th>{t("Lassen")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(assemblies.data.items.length > 20
                          ? assemblies.data.items.slice(
                              (assemblyPage - 1) * 20,
                              assemblyPage * 20,
                            )
                          : assemblies.data.items
                        ).map((row) => (
                          <tr
                            key={row.id}
                            className={
                              String(row.id) === assemblyId
                                ? "wi-row-selected"
                                : undefined
                            }
                          >
                            <td>{String(row.code || row.id)}</td>
                            <td>
                              {String(
                                row.name || row.title || t("Niet vastgelegd"),
                              )}
                            </td>
                            <td>
                              {String(row.drawing_no || t("Niet vastgelegd"))} ·{" "}
                              {String(row.revision || "—")}
                            </td>
                            <td>
                              <Link to={`${base}/lassen?assembly=${row.id}`}>{t("Lassen bekijken")}</Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="wi-pagination">
                    <span>{assemblies.data.total}{t(" onderdelen")}</span>
                    <div className="wi-actions">
                      <Button
                        variant="ghost"
                        disabled={assemblyPage === 1}
                        onClick={() => setAssemblyPage((p) => p - 1)}
                      >{t("Vorige")}</Button>
                      <Button
                        variant="ghost"
                        disabled={assemblyPage * 20 >= assemblies.data.total}
                        onClick={() => setAssemblyPage((p) => p + 1)}
                      >{t("Volgende")}</Button>
                    </div>
                  </div>
                </>
              ) : assemblies.data ? (
                <p className="wi-muted">{t("Nog geen onderdelen geregistreerd.")}</p>
              ) : null}
            </Card>
          </section>
          <div>
            <Button
              variant="ghost"
              disabled={!writable}
              onClick={() => setConfirm(true)}
            >
              <Trash2 size={16} />{t(" Project verwijderen")}</Button>
          </div>
        </>
      ) : null}
      <ConfirmDialog
        open={confirm}
        title={t("Project verwijderen")}
        description={t("Het project en alle gekoppelde lassen, inspecties en documenten worden verwijderd. Deze actie kan niet ongedaan worden gemaakt.")}
        danger
        confirmLabel={deleting ? t("Verwijderen…") : t("Project verwijderen")}
        onConfirm={remove}
        onClose={() => {
          if (!deleting) setConfirm(false);
        }}
      />
    </MobilePageScaffold>
  );
}
