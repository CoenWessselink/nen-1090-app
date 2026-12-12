import { t, useLanguage } from '@/i18n';
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAssembly } from "@/api/assemblies";
import { useAccess } from "@/hooks/useAccess";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Plus, Pencil, Trash2 } from "lucide-react";
import {
  getProject,
  getProjectAssemblies,
  getProjectWelds,
  deleteProject,
} from "@/api/projects";
import { fetchCeAggregate } from "@/api/ceAggregateApi";
import { getDossierReview } from "@/api/workflow";
import { blockerDestination, isCurrentDossierRelease } from "@/features/ce-dossier/dossierReviewModel";
import { dossierBlockerMessage, dossierRequirementLabel } from "@/features/ce-dossier/dossierReviewLanguage";
import { projectBasisPath, projectFlowSummary, projectNextAction } from "./projectFlowModel";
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
import { ProjectInvitationButton } from "./ProjectInvitation";
import type { Weld } from "@/types/domain";

export function MobileProject360Page() {
  useLanguage();
  const writable = useAccess("projects.write");
  const canInvite = useAccess("projects.invite");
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
  const summary = useMemo(() => projectFlowSummary(aggregate.data?.welds || [], aggregate.data?.inspections || []), [aggregate.data]);
  const attention = summary.rows.filter(row => !["conform", "not_applicable"].includes(row.outcome)).slice(0, 5);
  const nextAction = project.data ? projectNextAction({
    projectId, project: project.data,
    welds: aggregate.data && !aggregate.isError ? welds : undefined,
    inspections: aggregate.data && !aggregate.isError ? inspections : undefined,
    review: review.isError ? undefined : review.data,
    writable, canCreateWeld, support, summary,
  }) : null;
  const released = isCurrentDossierRelease(review.isError ? undefined : review.data);
  const requirements = review.data?.requirements;
  const base = `/projecten/${encodeURIComponent(projectId)}`;
  useEffect(() => {
    if (!project.data || !location.hash) return;
    if (["#onderdelen", "#uitgangspunten"].includes(location.hash))
      document.getElementById(location.hash.slice(1))?.scrollIntoView?.({ block: "start" });
  }, [project.data, location.hash]);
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
              onClick={() => navigate(`${base}/bewerken?step=project`)}
            >
              <Pencil size={16} />{t("Projectgegevens wijzigen")}</Button>
          ) : null}
          {project.data && canInvite && writable && !support && <>
            <ProjectInvitationButton key={projectId} projectId={projectId}
              title={projectCode(project.data) + " · " + projectTitle(project.data)} />
            <Button variant="secondary" onClick={() => navigate(base + '/uitnodigingen')}>
              {t("Projectkaart extern delen")}
            </Button>
          </>}
          {canCreateWeld ? (
            <Button variant="secondary" onClick={() => navigate(`${base}/lassen/nieuw`)}>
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
          {nextAction ? <section className="wi-project-next" aria-label={t("Eerstvolgende actie")}>
            <div><span className="wi-project-next-eyebrow">{t("Eerstvolgende actie")}</span><h2>{nextAction.title}</h2><p>{nextAction.detail}</p></div>
            <Link className="btn btn-primary" to={nextAction.to}>{nextAction.title}<ArrowRight size={17} aria-hidden="true" /></Link>
          </section> : <ResourceState loading={aggregate.isPending && !support} error={aggregate.error} onRetry={() => void aggregate.refetch()} />}
          <div className="wi-grid-3">
            <Metric label={support ? t("Geregistreerde lassen") : t("Conforme lassen")}
              value={support ? supportWelds.data?.total : aggregate.data && !aggregate.isError ? `${summary.conform} / ${summary.total}` : undefined}
              note={support ? t("Open een inspectie voor de beoordeling") : aggregate.isError ? t("Bron niet geladen") : t("Gebaseerd op opgeslagen controlepunten")} />
            <Metric label={t("Open lasacties")}
              value={support ? undefined : aggregate.data && !aggregate.isError ? summary.open : undefined}
              note={support ? t("Open een inspectie voor de beoordeling") : aggregate.data && !aggregate.isError ? t("{value0} niet gecontroleerd · {value1} afwijkingen · {value2} in controle", { value0: summary.uninspected, value1: summary.rejected, value2: summary.inControl }) : t("Bron niet geladen")} />
            <Metric label={t("Rapportstatus")}
              value={review.data && !review.isError ? released ? t("Vrijgegeven") : reviewStatusLabel(review.data.status === "released" ? "draft" : review.data.status) : undefined}
              note={released ? t("Vrijgave geregistreerd") : review.isError ? t("Bron niet geladen") : t("Beoordeling blijft afzonderlijk")} />
          </div>
          <div className="wi-split">
            <div className="wi-stack">
              <h2>{t("Open werk in dit project")}</h2>
              {!support ? <ResourceState error={aggregate.error} onRetry={() => void aggregate.refetch()} /> : null}
              {!aggregate.isError && attention.length ? <div className="wi-project-open-list">
                {attention.map(({ weld, outcome }) => {
                  const inspectionPath = `${base}/lassen/${encodeURIComponent(String(weld.id))}/inspectie${outcome === "not_conform" ? "?view=repair" : ""}`;
                  return <div className="wi-project-open-row" key={String(weld.id)}>
                    <div><Link to={inspectionPath}><strong>{weldNumber(weld as Weld)}</strong></Link><small>{String(weld.location || weld.assembly_name || weld.assembly_code || "")}</small></div>
                    <div className="wi-stack"><InspectionStatus value={outcome} /><Link to={inspectionPath}>{outcome === "not_conform" ? t("Herstel bekijken") : t("Inspectie openen")}</Link></div>
                  </div>;
                })}
                <ActionLink to={`${base}/lassen`} title={t("Volledige werklijst openen")} detail={t("Zoeken, filteren en verder controleren binnen dit project.")} />
              </div> : aggregate.data && !aggregate.isError ? <Message>{welds.length ? t("De geladen lassen zijn beoordeeld. Controleer het dossier voor de volgende stap.") : canCreateWeld ? t("Voeg de eerste las toe om het inspectiewerk te starten.") : t("Nog geen lassen geregistreerd in dit project.")}</Message> : null}
              {support ? <ActionLink to={`${base}/lassen`} title={t("Lassen en inspecties bekijken")} detail={t("Registraties binnen deze meekijksessie")} /> : null}
              <ResourceState error={review.error} onRetry={() => void review.refetch()} />
              {review.data && !review.isError ? <Card className="wi-panel"><h3>{t("Rapportage en onderbouwing")}</h3>
                <p className="wi-muted">{requirements ? t("{value0} van {value1} dossieronderdelen onderbouwd", { value0: requirements.filter(item => item.satisfied).length, value1: requirements.length }) : t("Bron niet geladen")}</p>
                {review.data.blockers.length ? <div className="wi-action-list">{review.data.blockers.slice(0, 4).map((blocker, index) => {
                  const requirement = requirements?.find(item => item.key === blocker.section);
                  const target = blockerDestination(projectId, blocker);
                  const to = !writable && (target.startsWith(base + "/bewerken") || target.startsWith("/settings-v2"))
                    ? projectBasisPath(projectId, false) : target;
                  return <ActionLink key={`${blocker.code}-${index}`} to={to} title={dossierBlockerMessage(blocker)} detail={requirement ? dossierRequirementLabel(requirement) : t("Dossier")} />;
                })}</div> : null}
                <ActionLink to={`${base}/ce-v2`} title={t("Rapportage openen")} detail={t("Onderbouwing, beoordeling en rapport bij elkaar.")} />
              </Card> : null}
            </div>
            <div className="wi-stack">
              <Card className="wi-panel"><h2>{t("Projectgegevens")}</h2><DetailList items={[
                [t("Opdrachtgever"), projectClient(project.data)], [t("Projectnummer"), projectCode(project.data)],
                [t("Projectnaam"), projectTitle(project.data)], [t("Lascoördinator"), project.data.coordinator_name],
              ]} /></Card>
              <section id="uitgangspunten" className="wi-project-basis"><Card className="wi-panel"><h2>{t("Uitgangspunten")}</h2><DetailList items={[
                [t("Uitvoeringsklasse"), projectExecutionClass(project.data)],
                [t("Inspectietemplate"), String(project.data.inspection_template_name || project.data.template_name || (project.data.inspection_template_id || project.data.default_template_id ? t("Template gekoppeld") : t("Nog niet gekoppeld")))],
                ["ISO 3834", String(project.data.iso3834_level || "")], ["ISO 5817", String(project.data.iso5817_level || "")],
              ]} />
              {writable ? <div className="wi-actions"><Link className="btn btn-secondary" to={projectBasisPath(projectId)}>{t("Uitgangspunten bekijken of wijzigen")}</Link></div> : null}
              </Card></section>
            </div>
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
          {writable && <details className="wi-details"><summary>{t("Projectbeheer")}</summary>
            <Button
              variant="ghost"
              disabled={!writable}
              onClick={() => setConfirm(true)}
            >
              <Trash2 size={16} />{t(" Project verwijderen")}</Button>
          </details>}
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
