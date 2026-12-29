import { useConnection, useOutbox } from "@/features/welds/offline/FieldMode";
import { t, useLanguage } from '@/i18n';
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, CheckCircle2, Download, FileText, LockKeyhole, RefreshCw } from "lucide-react";
import { fetchCeAggregate } from "@/api/ceAggregateApi";
import { getProject } from "@/api/projects";
import { getDossierReview, releaseDossier, reviewDossier } from "@/api/workflow";
import { ApiError, downloadUrlAsBlob } from "@/api/client";
import { useAccess } from "@/hooks/useAccess";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/modal/Modal";
import { blockerDestination, blockerSourceKind, isCurrentDossierRelease, reviewAcknowledgementsComplete } from "@/features/ce-dossier/dossierReviewModel";
import { dossierBlockerMessage, dossierRequirementDetails, dossierRequirementLabel } from "@/features/ce-dossier/dossierReviewLanguage";
import { reportInspectionSummary, reportSnapshotKey, reportSourceMatches } from "@/features/ce-dossier/reportWorkflowModel";
import { ReportPreviewCard } from "@/features/ce-dossier/ReportPreviewCard";
import { ReportEvidenceSection, type ReportSection } from "@/features/ce-dossier/ReportEvidenceSection";
import { canonicalCeReportPdfFilename } from "@/lib/ce-report-pdf-title";
import { MobilePageScaffold } from "./MobilePageScaffold";
import { DetailList, Message, ProjectTabs, ResourceState, dateTime, useSupportReadScope } from "./WorkflowUI";
import { reviewStatusLabel } from "./workflowModel";
import { ProjectSourceLinksModal } from "@/features/ce-dossier/ProjectSourceLinksModal";
import type { ProjectSourceKind } from "@/api/projectSources";
import "./report-workflow.css";

export function MobileCeDossierPage() {
  const { projectId = "" } = useParams();
  return <ProjectDossier key={projectId} projectId={projectId} />;
}

function ProjectDossier({ projectId }: { projectId: string }) {
  useLanguage();
  const support = useSupportReadScope();
  const [params] = useSearchParams();
  const cache = useQueryClient();
  const permission = useAccess("projects.write");
  const writable = permission && !support;
  const { entries } = useOutbox();
  const online = useConnection();
  const pendingInspection = entries.some(entry => entry.projectId === projectId);
  const reviewer = useAccess("dossier.review") && !support && online && !pendingInspection;
  const lock = useRef(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const downloadRequest = useRef(0);
  const downloadAbort = useRef<AbortController | null>(null);
  const [reason, setReason] = useState("");
  const [acknowledged, setAcknowledged] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [releaseReason, setReleaseReason] = useState("");
  const [stale, setStale] = useState(false);
  const [sourceKind, setSourceKind] = useState<ProjectSourceKind | null>(null);
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => getProject(projectId),
  });
  const aggregate = useQuery({
    queryKey: ["project", projectId, "aggregate"],
    queryFn: () => fetchCeAggregate(projectId),
    enabled: !support,
  });
  const review = useQuery({
    queryKey: ["project", projectId, "review"],
    queryFn: () => getDossierReview(projectId),
    refetchOnWindowFocus: false,
  });
  const base = `/projecten/${encodeURIComponent(projectId)}`;
  const state = review.data;
  const requestedReview = params.get("tab") === "review";
  const hasState = Boolean(state);
  useEffect(() => {
    setAcknowledged([]);
    setReleaseOpen(false);
  }, [state?.revision, state?.source_hash]);
  useEffect(() => {
    if (requestedReview && hasState) reviewHeading.current?.scrollIntoView?.({ block: "start" });
  }, [requestedReview, hasState]);
  useEffect(() => {
    downloadAbort.current = null;
    setDownloading(false);
    return () => {
      downloadRequest.current += 1;
      downloadAbort.current?.abort();
    };
  }, [projectId, support]);

  const sourceReady = !stale && !project.isError && !review.isError && (
    support || (!aggregate.isError && reportSourceMatches(state, aggregate.data))
  );
  const released = sourceReady && isCurrentDossierRelease(state);
  const summary = useMemo(() => reportInspectionSummary(aggregate.data), [aggregate.data]);
  const inspectedRows = aggregate.data?.inspections || [];
  const basis = state?.report_basis;
  const basisReady = !basis || Boolean(basis.manufacturer.trim().length >= 2 && basis.acceptance_level.trim());
  const noBlockers = Boolean(state && state.blockers.length === 0 && basisReady);
  const underpinned = Boolean(state?.requirements.length && state.requirements.every((item) => item.satisfied));
  const reviewed = Boolean(sourceReady && state?.latest_review?.decision === "approved" && state.latest_review.revision === state.revision);
  const canApprove = Boolean(reviewer && sourceReady && !busy && state?.can_review && noBlockers && underpinned && reason.trim() && reviewAcknowledgementsComplete(state, acknowledged));
  const canRelease = Boolean(reviewer && sourceReady && !busy && state?.can_release && reviewed && noBlockers && !released);
  const sourceMismatch = !support && Boolean(state && aggregate.data && !reportSourceMatches(state, aggregate.data));
  const projectName = String(project.data?.name || t("Project"));
  const firstOpen = summary?.firstOpenWeld;
  const openWeldPath = firstOpen?.id
    ? `${base}/lassen/${encodeURIComponent(String(firstOpen.id))}/inspectie`
    : `${base}/lassen`;
  const firstBlocker = state?.blockers[0];
  const nextSource = firstBlocker && firstBlocker.code !== "SOURCE_EVIDENCE_MISSING" && !summary?.open ? blockerSourceKind(firstBlocker) : null;
  const nextPath = summary?.open ? openWeldPath : firstBlocker ? blockerDestination(projectId, firstBlocker) : `${base}/lassen`;
  const statusLabel = !sourceReady ? t("Actuele status niet bevestigd") : released ? t("Vrijgegeven") : reviewStatusLabel(state?.status === "released" ? "draft" : state?.status);
  const title = released ? t("Rapport vrijgegeven") : sourceReady && noBlockers && underpinned ? t("Rapport beoordelen") : t("Rapportage afronden");
  const sections: ReportSection[] = [
    { key: "welds", title: t("Lassen"), to: `${base}/lassen` },
    { key: "inspections", title: t("Inspecties"), to: `${base}/lassen` },
    { key: "attachments", title: t("Documenten"), to: `${base}/documenten` },
    { key: "welders", title: t("Lassers"), to: "/settings-v2?section=welders" },
    { key: "materials", title: t("Materialen"), to: "/settings-v2?section=materials" },
    { key: "wps", title: t("WPS / WPQR"), to: "/settings-v2?section=wps" },
  ];

  async function recordReview(decision: "approved" | "changes_requested") {
    if (!reviewer || !state?.can_review || lock.current || !sourceReady) return;
    if (!reason.trim()) {
      setError(t("Geef een toelichting bij de beoordeling."));
      return;
    }
    if (decision === "approved" && !canApprove) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const next = await reviewDossier(projectId, {
        expected_revision: state.revision,
        decision,
        reason: reason.trim(),
        acknowledged_sections: acknowledged,
      });
      cache.setQueryData(["project", projectId, "review"], next);
      setReason("");
      setMessage(decision === "approved"
        ? t("Beoordeling vastgelegd voor deze bronversie. Je kunt nu de formele vrijgave uitvoeren als er geen blokkades zijn.")
        : t("Aanvulling gevraagd. De toelichting is aan de dossierhistorie toegevoegd."));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["projects", "overview"] }),
        cache.invalidateQueries({ queryKey: ["project-history", projectId] }),
        cache.invalidateQueries({ queryKey: ["reports"] }),
      ]);
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 409) setStale(true);
      setError(problem instanceof Error ? problem.message : t("De beoordeling kon niet worden opgeslagen."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function release() {
    if (!canRelease || !state?.latest_review || lock.current || !releaseReason.trim()) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const next = await releaseDossier(projectId, {
        expected_revision: state.revision,
        review_id: state.latest_review.id,
        reason: releaseReason.trim(),
      });
      cache.setQueryData(["project", projectId, "review"], next);
      setReleaseOpen(false);
      setReleaseReason("");
      setMessage(t("De formele vrijgave is geregistreerd met gebruiker, tijdstip en bronversie."));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["projects", "overview"] }),
        cache.invalidateQueries({ queryKey: ["project", projectId, "aggregate"] }),
        cache.invalidateQueries({ queryKey: ["project-history", projectId] }),
        cache.invalidateQueries({ queryKey: ["reports"] }),
      ]);
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 409) setStale(true);
      setError(problem instanceof Error ? problem.message : t("De vrijgave kon niet worden opgeslagen."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function refresh() {
    setAcknowledged([]);
    setReleaseOpen(false);
    const results = await Promise.all([
      review.refetch(),
      project.refetch(),
      ...(!support ? [aggregate.refetch()] : []),
    ]);
    if (results.every((result) => result.isSuccess)) setStale(false);
  }

  function openReview() {
    reviewHeading.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
    reviewHeading.current?.focus({ preventScroll: true });
  }

  async function downloadReport() {
    if (support || downloading || !state || !sourceReady || downloadAbort.current) return;
    const request = ++downloadRequest.current;
    const controller = new AbortController();
    downloadAbort.current = controller;
    const expected = reportSnapshotKey(state);
    setDownloading(true);
    setError("");
    try {
      const current = await getDossierReview(projectId);
      if (request !== downloadRequest.current) return;
      cache.setQueryData(["project", projectId, "review"], current);
      if (reportSnapshotKey(current) !== expected) throw new Error(t("De rapportbron is gewijzigd. Controleer de actuele versie voordat je downloadt."));
      // force=true requests the current source; the server still reuses its
      // fingerprint-matched PDF cache. Nothing is generated on page load.
      const result = await downloadUrlAsBlob(`/projects/${encodeURIComponent(projectId)}/exports/compliance/pdf?download=true&force=true`, {
        method: "GET", timeoutMs: 120_000, signal: controller.signal,
      });
      if (request !== downloadRequest.current) return;
      const after = await getDossierReview(projectId);
      if (request !== downloadRequest.current) return;
      cache.setQueryData(["project", projectId, "review"], after);
      if (reportSnapshotKey(after) !== expected) throw new Error(t("De rapportbron is gewijzigd. Controleer de actuele versie voordat je downloadt."));
      const filename = result.filename || canonicalCeReportPdfFilename(project.data, new Date().toISOString());
      if (!filename) throw new Error(t("De rapportbestandsnaam ontbreekt. Open het rapport opnieuw."));
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (problem) {
      if (request === downloadRequest.current && !controller.signal.aborted) {
        setError(problem instanceof Error ? problem.message : t("Download mislukt."));
        void aggregate.refetch();
      }
    } finally {
      if (request === downloadRequest.current) {
        downloadAbort.current = null;
        setDownloading(false);
      }
    }
  }

  return (
    <MobilePageScaffold
      title={t("Rapportage")}
      subtitle={projectName}
      backTo={`${base}/lassen`}
      rightSlot={<Button variant="secondary" disabled={busy || downloading || review.isFetching || aggregate.isFetching} onClick={refresh}><RefreshCw size={16} />{t("Vernieuwen")}</Button>}
    >
      <ProjectTabs projectId={projectId} active="ce-v2" />
      {pendingInspection && <Message tone="warning">{t("Synchroniseer eerst de lokale inspecties van dit project voordat je beoordeelt of vrijgeeft.")}</Message>}
      <div className="wi-report-workflow">
        <div className="wi-report-title">
          <div><h2>{title}</h2><p>{released ? t("Het rapport en de bijlagen horen bij deze vastgelegde projectversie.") : t("Bekijk het rapport en handel de open punten vanuit dit project af.")}</p></div>
          {state ? <Badge tone={released ? "success" : "neutral"}>{statusLabel}</Badge> : null}
        </div>
        {support ? <Message>{t("Je bekijkt de vastgelegde dossierbeoordeling. Documenten, bronbestanden en wijzigingen vallen buiten deze meekijksessie.")}</Message> : null}
        {error ? <Message tone="error">{error}</Message> : null}
        {message ? <Message tone="success">{message}</Message> : null}
        {stale || sourceMismatch ? (
          <Message tone="warning">{t("De bron is gewijzigd sinds deze beoordeling werd geopend. Je toelichting is behouden.")}{" "}<Button variant="secondary" onClick={refresh}>{t("Actuele bron laden en opnieuw controleren")}</Button></Message>
        ) : null}
        <ResourceState error={project.error || review.error || (!support ? aggregate.error : undefined)} loading={project.isPending || review.isPending || (!support && aggregate.isPending)} onRetry={refresh} />
        {state ? (
          <>
            <div className={`wi-report-layout${support ? " wi-report-layout-readonly" : ""}`}>
              <div className="wi-report-main">
                {!support && summary ? (
                  <div className="wi-report-counts" aria-label={t("Inspectieresultaten")}>
                    <div><span>{t("Totaal lassen")}</span><strong>{sourceReady ? summary.total : "—"}</strong></div>
                    <div><span>{t("Conform")}</span><strong>{sourceReady ? summary.conform : "—"}</strong></div>
                    <div><span>{t("Open lasacties")}</span><strong>{sourceReady ? summary.open : "—"}</strong></div>
                  </div>
                ) : null}
                {sourceReady && state.latest_review?.decision === "approved" && state.latest_review.revision !== state.revision && (
                  <Message tone="warning">{t("De vorige beoordeling hoort bij een andere bronversie. Beoordeel dit dossier opnieuw voor een nieuwe vrijgave. Eerder opgeslagen rapporten blijven in het archief.")}</Message>
                )}
                {basis && <Card className="wi-report-review-card">
                  <DetailList items={[
                    [t("Fabrikant"), basis.manufacturer || t("Niet vastgelegd")],
                    [t("Aanvaardingsniveau"), basis.acceptance_level || t("Niet vastgelegd")],
                  ]} />
                </Card>}
                {state.blockers.length ? (
                  <Card className="wi-report-blockers">
                    <h2>{t("Open dossierpunten")}</h2>
                    <p className="wi-muted">{t("Los de open punten op. Je komt direct bij de juiste las of onderbouwing.")}</p>
                    <ul className="wi-report-blocker-list">
                      {state.blockers.map((blocker, index) => {
                        const requirement = state.requirements.find((item) => item.key === blocker.section);
                        const label = requirement ? dossierRequirementLabel(requirement) : blocker.section || blocker.entity_type || t("Dossier");
                        const source = blocker.code !== "SOURCE_EVIDENCE_MISSING" ? blockerSourceKind(blocker) : null;
                        return <li key={`${blocker.code}:${index}`}>
                          <div><strong>{label}</strong><p>{dossierBlockerMessage(blocker)}</p></div>
                          {writable ? source ? <Button variant="secondary" disabled={busy} onClick={() => setSourceKind(source)}>{t("Aanvullen")}<ArrowRight size={15} /></Button> : <Link to={blockerDestination(projectId, blocker)}>{t("Aanvullen")}<ArrowRight size={15} /></Link> : <span>{t("Alleen bekijken")}</span>}
                        </li>;
                      })}
                    </ul>
                  </Card>
                ) : sourceReady && !released ? <Message tone={underpinned ? "success" : "info"}>{t("Er zijn geen open dossierpunten. Controleer de onderbouwing vóór de beoordeling.")}</Message> : null}
                {released ? (
                  <Card className="wi-report-release-card">
                    <div className="wi-report-release-confirmed"><CheckCircle2 size={22} /><div><strong>{t("Vrijgave geregistreerd")}</strong><p>{dateTime(state.release?.released_at)} · {state.release?.actor_name || t("Gebruiker vastgelegd")}</p></div></div>
                    <h2>{t("Alles voor de oplevering")}</h2>
                    <DetailList items={[
                      [t("Dossierbeoordeling"), t("Vastgelegd")],
                      [t("Formele vrijgave"), t("Bevestigd door bevoegde gebruiker")],
                      [t("Beoordeeld door"), state.latest_review?.actor_name || t("Gebruiker vastgelegd")],
                    ]} />
                    <p className="wi-muted">{t("Inspecties, foto’s, herstelgeschiedenis en bijlagen blijven bij dezelfde projectversie.")}</p>
                  </Card>
                ) : (
                  <Card className="wi-report-review-card">
                    <h2 ref={reviewHeading} tabIndex={-1} id="report-review">{t("Controle vóór vrijgave")}</h2>
                    <p className="wi-muted">{t("Bevestig ieder vereist onderdeel afzonderlijk. Een compleet dossier is nog geen formele vrijgave.")}</p>
                    <div className="wi-report-checklist">
                      {state.requirements.map((requirement) => {
                        const details = dossierRequirementDetails(requirement, state.blockers);
                        return <label className="wi-checkbox wi-report-check" key={requirement.key}>
                          <input type="checkbox" disabled={!reviewer || busy || !sourceReady || !state.can_review} checked={acknowledged.includes(requirement.key)} onChange={(event) => setAcknowledged((current) => event.target.checked ? [...current, requirement.key] : current.filter((key) => key !== requirement.key))} />
                          <span><strong>{dossierRequirementLabel(requirement)}</strong>
                            <Badge tone={requirement.satisfied ? "success" : "warning"}>{requirement.satisfied ? t("Onderbouwd") : t("Aanvulling nodig")}</Badge>
                            {details ? <small>{details}</small> : null}
                          </span>
                        </label>;
                      })}
                      {!state.requirements.length ? <Message tone="warning">{t("De vereiste dossieronderdelen zijn nog niet beschikbaar. Goedkeuren blijft geblokkeerd.")}</Message> : null}
                    </div>
                    {reviewed ? <Message tone="success">{t("Beoordeling vastgelegd")} · {state.latest_review?.actor_name || t("Gebruiker vastgelegd")}</Message> : null}
                    {state.latest_review?.reason ? <blockquote className="wi-report-review-reason">{state.latest_review.reason}</blockquote> : null}
                    {reviewer && <><label className="wi-field">{t("Toelichting bij beoordeling")}<textarea disabled={!reviewer || busy} value={reason} onChange={(event) => setReason(event.target.value)} placeholder={t("Beschrijf de beoordeling of de benodigde aanvulling.")} /></label>
                    <div className="wi-actions wi-report-review-actions">
                      <Button variant="secondary" disabled={!reviewer || busy || !sourceReady || !state.can_review || !reason.trim()} onClick={() => recordReview("changes_requested")}>{t("Aanvulling vragen")}</Button>
                      <Button disabled={!canApprove} onClick={() => recordReview("approved")}>{t("Beoordeling goedkeuren")}</Button>
                    </div></>}
                  </Card>
                )}
              </div>
              {!support ? <ReportPreviewCard projectId={projectId} projectName={projectName} clientName={String(project.data?.client_name || "")} review={state} summary={summary} released={released} sourceReady={sourceReady} /> : null}
            </div>
            {support ? <Card className="wi-report-version"><h2>{t("Bron en rapport")}</h2><DetailList items={[
              [t("Bronversie"), state.revision], ["SHA-256", state.source_hash || t("Niet aangeleverd")],
              [t("Beoordeeld door"), state.latest_review?.actor_name || t("Nog niet beoordeeld")],
              [t("Beoordeling"), dateTime(state.latest_review?.created_at)],
            ]} /><Link to={`${base}/historie`}>{t("Alle dossieracties bekijken")}</Link></Card> : null}
            {!support ? (
              <section className="wi-report-sources" aria-labelledby="report-source-title">
                <div className="wi-report-section-title"><h2 id="report-source-title">{t("Onderbouwing beheren")}</h2><Link to={writable ? `${base}/bewerken?step=uitgangspunten` : `${base}/overzicht#uitgangspunten`}>{t("Uitgangspunten bekijken")}<ArrowRight size={15} /></Link></div>
                <div className="wi-report-source-grid">
                  {sections.map((section) => <ReportEvidenceSection key={section.key} section={section} rows={aggregate.data?.[section.key] || []} inspections={inspectedRows} loaded={Boolean(aggregate.data)} writable={writable} busy={busy} onManage={setSourceKind} />)}
                </div>
              </section>
            ) : null}
            {!support ? <div className="wi-sticky-actions wi-report-actions">
              <div className="wi-report-action-caption">{released ? <CheckCircle2 size={19} /> : <LockKeyhole size={19} />}<div><strong>{released ? t("Rapport beschikbaar") : canRelease ? t("Gereed voor formele vrijgave") : t("Vrijgave nog niet beschikbaar")}</strong><small>{released ? t("Deze projectversie is formeel vrijgegeven.") : t("Beoordeling en vrijgave blijven afzonderlijke stappen.")}</small></div></div>
              <div className="wi-actions">
                {reviewer && <Button variant={canRelease ? "primary" : "secondary"} disabled={!canRelease} onClick={() => setReleaseOpen(true)}>{released ? t("Vrijgave geregistreerd") : t("Formeel vrijgeven")}</Button>}
                {released ? <Button disabled={downloading || !sourceReady} onClick={downloadReport}><Download size={17} />{downloading ? t("Rapport ophalen…") : t("Definitief rapport downloaden")}</Button> : canRelease ? <Link className="btn btn-secondary" to={`${base}/ce-report`}><FileText size={17} />{t("Rapport controleren")}</Link> : writable && sourceReady && (state.blockers.length || summary?.open) ? nextSource && writable ? <Button onClick={() => setSourceKind(nextSource)}><ArrowRight size={17} />{t("Open punten afronden")}</Button> : <Link className="btn btn-primary" to={nextPath}><ArrowRight size={17} />{t("Open punten afronden")}</Link> : <Button variant="secondary" disabled={!sourceReady} onClick={openReview}>{t("Naar beoordeling")}<ArrowRight size={17} /></Button>}
              </div>
            </div> : null}
            {!support && !released && sourceReady ? <div className="wi-report-concept-download"><Button variant="ghost" disabled={downloading} onClick={downloadReport}><Download size={16} />{downloading ? t("Rapport ophalen…") : t("Concept downloaden")}</Button><span>{t("Een concept bevat de huidige resultaten en open punten.")}</span></div> : null}
          </>
        ) : null}
      </div>
      {sourceKind ? <ProjectSourceLinksModal projectId={projectId} projectName={projectName} kind={sourceKind} onClose={() => setSourceKind(null)} /> : null}
      <Modal open={releaseOpen} onClose={() => !busy && setReleaseOpen(false)} title={t("Dossier formeel vrijgeven")}>
        <div className="wi-workflow-body">
          <p>{t("Je geeft de beoordeelde bronversie van")}{" "}{projectName}{t(" vrij. Je identiteit en het tijdstip worden bij deze vrijgave vastgelegd.")}</p>
          {error ? <Message tone="error">{error}</Message> : null}
          {basis && <DetailList items={[[t("Fabrikant"), basis.manufacturer], [t("Aanvaardingsniveau"), basis.acceptance_level]]} />}
          <DetailList items={[[t("Beoordeling"), state?.latest_review?.id || t("Niet beschikbaar")], [t("Bronversie"), state?.revision || t("Niet beschikbaar")]]} />
          <label className="wi-field">{t("Toelichting bij vrijgave")}<textarea value={releaseReason} disabled={busy} onChange={(event) => setReleaseReason(event.target.value)} /></label>
          <div className="wi-actions"><Button variant="secondary" disabled={busy} onClick={() => setReleaseOpen(false)}>{t("Annuleren")}</Button><Button disabled={!canRelease || !releaseReason.trim()} onClick={release}>{busy ? t("Vrijgeven…") : t("Vrijgave bevestigen")}</Button></div>
        </div>
      </Modal>
    </MobilePageScaffold>
  );
}
