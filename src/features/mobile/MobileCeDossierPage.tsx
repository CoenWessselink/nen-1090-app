import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { fetchCeAggregate } from "@/api/ceAggregateApi";
import { getProject } from "@/api/projects";
import {
  getDossierReview,
  releaseDossier,
  reviewDossier,
} from "@/api/workflow";
import { ApiError } from "@/api/client";
import { useAccess } from "@/hooks/useAccess";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/modal/Modal";
import {
  inspectionOutcomeForWeld,
  documentEvidence,
} from "@/features/ce-dossier/reportEvidence";
import {
  blockerDestination,
  isCurrentDossierRelease,
  reviewAcknowledgementsComplete,
} from "@/features/ce-dossier/dossierReviewModel";
import { MobilePageScaffold } from "./MobilePageScaffold";
import {
  DetailList,
  InspectionStatus,
  Message,
  Metric,
  ProjectTabs,
  ResourceState,
  dateTime,
  fileLabel,
  useSupportReadScope,
} from "./WorkflowUI";
import { reviewStatusLabel } from "./workflowModel";
import { ProjectSourceLinksModal } from "@/features/ce-dossier/ProjectSourceLinksModal";
import type { ProjectSourceKind } from "@/api/projectSources";

type Row = Record<string, unknown>;
type Section = {
  key:
    "welds" | "inspections" | "attachments" | "materials" | "wps" | "welders";
  title: string;
  to: string;
};
export function MobileCeDossierPage() {
  const { projectId = "" } = useParams();
  return <ProjectDossier key={projectId} projectId={projectId} />;
}
function ProjectDossier({ projectId }: { projectId: string }) {
  const support = useSupportReadScope();
  const [params, setParams] = useSearchParams();
  const cache = useQueryClient();
  const writable = useAccess("projects.write");
  const lock = useRef(false);
  const [reason, setReason] = useState("");
  const [acknowledged, setAcknowledged] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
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
  const base = `/projecten/${projectId}`;
  const reviewTab = support || params.get("tab") === "review";
  const state = review.data;
  useEffect(() => {
    setAcknowledged([]);
    setReleaseOpen(false);
  }, [state?.revision]);
  const released = isCurrentDossierRelease(state);
  const welds = aggregate.data?.welds || [];
  const inspections = aggregate.data?.inspections || [];
  const outcomes = welds.map((weld) =>
    inspectionOutcomeForWeld(weld, inspections),
  );
  const failed = outcomes.filter((value) => value === "not_conform").length;
  const unassessed = outcomes.filter(
    (value) => value === "uninspected" || value === "in_control",
  ).length;
  const sections: Section[] = [
    { key: "welds", title: "Lassen", to: `${base}/lassen` },
    { key: "inspections", title: "Inspecties", to: `${base}/lassen` },
    { key: "attachments", title: "Documenten", to: `${base}/documenten` },
    { key: "welders", title: "Lassers", to: "/settings-v2?section=welders" },
    {
      key: "materials",
      title: "Materialen",
      to: "/settings-v2?section=materials",
    },
    { key: "wps", title: "WPS / WPQR", to: "/settings-v2?section=wps" },
  ];
  async function recordReview(decision: "approved" | "changes_requested") {
    if (!writable || !state || lock.current || stale) return;
    if (!reason.trim()) {
      setError("Geef een toelichting bij de beoordeling.");
      return;
    }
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
      await cache.invalidateQueries({ queryKey: ["projects", "overview"] });
      setReason("");
      setMessage(
        decision === "approved"
          ? "Beoordeling vastgelegd voor deze bronversie. Je kunt nu de formele vrijgave uitvoeren als er geen blokkades zijn."
          : "Aanvulling gevraagd. De toelichting is aan de dossierhistorie toegevoegd.",
      );
      await cache.invalidateQueries({
        queryKey: ["project-history", projectId],
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setStale(true);
      setError(
        e instanceof Error
          ? e.message
          : "De beoordeling kon niet worden opgeslagen.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function release() {
    if (
      !writable ||
      !state?.latest_review ||
      lock.current ||
      stale ||
      !releaseReason.trim()
    )
      return;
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
      await cache.invalidateQueries({ queryKey: ["projects", "overview"] });
      setReleaseOpen(false);
      setReleaseReason("");
      setMessage(
        "De formele vrijgave is geregistreerd met gebruiker, tijdstip en bronversie.",
      );
      await cache.invalidateQueries({
        queryKey: ["project", projectId, "aggregate"],
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setStale(true);
      setError(
        e instanceof Error
          ? e.message
          : "De vrijgave kon niet worden opgeslagen.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function refresh() {
    setStale(false);
    setAcknowledged([]);
    await Promise.all([
      review.refetch(),
      ...(!support ? [aggregate.refetch()] : []),
    ]);
  }
  function itemName(row: Row, key: Section["key"]) {
    return key === "attachments"
      ? fileLabel(row)
      : String(
          row.name ||
            row.label ||
            row.weld_number ||
            row.weld_no ||
            row.code ||
            row.title ||
            row.method ||
            row.id ||
            "Onderdeel",
        );
  }
  return (
    <MobilePageScaffold
      title="CE-dossier"
      subtitle={String(
        project.data?.name || "Onderbouwing, beoordeling en formele vrijgave",
      )}
      backTo={`${base}/overzicht`}
      rightSlot={
        <>
          <Button variant="secondary" disabled={busy} onClick={refresh}>
            Vernieuwen
          </Button>
          {!support ? (
            <Link className="btn btn-primary" to={`${base}/ce-report`}>
              Rapportvoorbeeld
            </Link>
          ) : null}
        </>
      }
    >
      <ProjectTabs projectId={projectId} active="ce-v2" />
      <div className="wi-grid-3">
        <Metric
          label="Dossieronderdelen"
          value={
            state
              ? `${state.requirements.filter((item) => item.satisfied).length} / ${state.requirements.length}`
              : undefined
          }
          note="Aanwezigheid en onderbouwing"
        />
        <Metric
          label="Inspectieresultaten"
          value={
            aggregate.data
              ? failed
                ? `${failed} niet conform`
                : unassessed
                  ? `${unassessed} nog te beoordelen`
                  : welds.length
                    ? "Beoordeeld"
                    : "Geen lassen"
              : undefined
          }
          note="Afzonderlijk van dossiervolledigheid"
        />
        <Metric
          label="Formele vrijgave"
          value={
            state
              ? released
                ? "Vrijgegeven"
                : reviewStatusLabel(
                    state.status === "released" ? "draft" : state.status,
                  )
              : undefined
          }
          note={
            released
              ? dateTime(state?.release?.released_at)
              : "Expliciete beoordeling en vrijgave vereist"
          }
        />
      </div>
      {!support ? (
        <nav className="wi-tabs" aria-label="Dossierweergave">
          <button
            type="button"
            className={!reviewTab ? "active" : ""}
            onClick={() => {
              const next = new URLSearchParams(params);
              next.delete("tab");
              setParams(next);
            }}
          >
            Dossieroverzicht
          </button>
          <button
            type="button"
            className={reviewTab ? "active" : ""}
            onClick={() => {
              const next = new URLSearchParams(params);
              next.set("tab", "review");
              setParams(next);
            }}
          >
            Beoordelen en vrijgeven
          </button>
        </nav>
      ) : (
        <Message>
          Je bekijkt de vastgelegde dossierbeoordeling. Documenten,
          bronbestanden en wijzigingen vallen buiten deze meekijksessie.
        </Message>
      )}
      {error ? <Message tone="error">{error}</Message> : null}
      {message ? <Message tone="success">{message}</Message> : null}
      {stale ? (
        <Message tone="warning">
          De bron is gewijzigd sinds deze beoordeling werd geopend. Je
          toelichting is behouden.{" "}
          <Button variant="secondary" onClick={refresh}>
            Actuele bron laden en opnieuw controleren
          </Button>
        </Message>
      ) : null}
      <ResourceState
        error={aggregate.error || review.error}
        loading={(!support && aggregate.isPending) || review.isPending}
        onRetry={refresh}
      />
      {state ? (
        <>
          {state.blockers.length ? (
            <Card>
              <h2>Open dossierpunten</h2>
              <div className="wi-table-wrap">
                <table className="wi-table">
                  <thead>
                    <tr>
                      <th>Onderdeel</th>
                      <th>Waarom vrijgave geblokkeerd is</th>
                      <th>Volgende stap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.blockers.map((blocker, index) => (
                      <tr key={`${blocker.code}:${index}`}>
                        <td>
                          {blocker.section || blocker.entity_type || "Dossier"}
                        </td>
                        <td>{blocker.message}</td>
                        <td>
                          {!support ? (
                            <Link to={blockerDestination(projectId, blocker)}>
                              Aanvullen
                            </Link>
                          ) : (
                            "Alleen bekijken"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : (
            <Message tone="success">
              De server meldt geen open dossierpunten. Controleer de
              onderbouwing voordat je beoordeelt.
            </Message>
          )}
          {reviewTab ? (
            <div className="wi-split">
              <Card>
                <h2>Controle vóór vrijgave</h2>
                <p className="wi-muted">
                  Bevestig welke onderdelen je hebt beoordeeld. De registratie
                  geldt voor de hieronder genoemde bronversie.
                </p>
                <div className="wi-stack">
                  {state.requirements.map((requirement) => (
                    <label className="wi-checkbox" key={requirement.key}>
                      <input
                        type="checkbox"
                        disabled={!writable || busy || stale}
                        checked={acknowledged.includes(requirement.key)}
                        onChange={(e) =>
                          setAcknowledged((current) =>
                            e.target.checked
                              ? [...current, requirement.key]
                              : current.filter(
                                  (key) => key !== requirement.key,
                                ),
                          )
                        }
                      />
                      <span>
                        <strong>{requirement.label}</strong>
                        <br />
                        <Badge
                          tone={requirement.satisfied ? "success" : "warning"}
                        >
                          {requirement.satisfied
                            ? "Onderbouwd"
                            : "Aanvulling nodig"}
                        </Badge>
                        {typeof requirement.details === "string" ||
                        Array.isArray(requirement.details) ? (
                          <small>
                            {Array.isArray(requirement.details)
                              ? requirement.details.map(String).join(" · ")
                              : requirement.details}
                          </small>
                        ) : null}
                      </span>
                    </label>
                  ))}
                </div>
                <label className="wi-field">
                  Toelichting bij beoordeling
                  <textarea
                    disabled={!writable || busy}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Beschrijf de beoordeling of de benodigde aanvulling."
                  />
                </label>
                <div className="wi-actions">
                  <Button
                    variant="secondary"
                    disabled={
                      !writable ||
                      busy ||
                      stale ||
                      !state.can_review ||
                      !reason.trim()
                    }
                    onClick={() => recordReview("changes_requested")}
                  >
                    Aanvulling vragen
                  </Button>
                  <Button
                    disabled={
                      !writable ||
                      busy ||
                      stale ||
                      !state.can_review ||
                      state.blockers.length > 0 ||
                      !reason.trim() ||
                      !reviewAcknowledgementsComplete(state, acknowledged)
                    }
                    onClick={() => recordReview("approved")}
                  >
                    Beoordeling goedkeuren
                  </Button>
                </div>
              </Card>
              <div className="wi-stack">
                <Card>
                  <h2>Vrijgave</h2>
                  <DetailList
                    items={[
                      [
                        "Status",
                        released
                          ? "Vrijgegeven"
                          : reviewStatusLabel(state.status),
                      ],
                      [
                        "Beoordeeld door",
                        state.latest_review?.actor_name ||
                          "Nog niet beoordeeld",
                      ],
                      [
                        "Beoordeling",
                        dateTime(state.latest_review?.created_at),
                      ],
                      [
                        "Vrijgegeven door",
                        released
                          ? state.release?.actor_name || "Gebruiker vastgelegd"
                          : "Nog niet vrijgegeven",
                      ],
                      [
                        "Vrijgegeven op",
                        released ? dateTime(state.release?.released_at) : "—",
                      ],
                    ]}
                  />
                  {state.latest_review?.reason ? (
                    <p>{state.latest_review.reason}</p>
                  ) : null}
                  <Button
                    disabled={
                      !writable ||
                      busy ||
                      stale ||
                      !state.can_release ||
                      Boolean(aggregate.error) ||
                      released
                    }
                    onClick={() => setReleaseOpen(true)}
                  >
                    {released ? "Vrijgave geregistreerd" : "Formeel vrijgeven"}
                  </Button>
                  <small className="wi-muted">
                    Een wijziging in de brongegevens vraagt een nieuwe
                    beoordeling.
                  </small>
                </Card>
                <Card>
                  <h2>Bron en rapport</h2>
                  <DetailList
                    items={[
                      ["Bronversie", state.revision],
                      ["SHA-256", state.source_hash || "Niet aangeleverd"],
                    ]}
                  />
                  {!support ? (
                    <Link
                      className="btn btn-secondary"
                      to={`${base}/ce-report`}
                    >
                      Rapport controleren
                    </Link>
                  ) : null}
                  <Link to={`${base}/historie`}>
                    Alle dossieracties bekijken
                  </Link>
                </Card>
              </div>
            </div>
          ) : (
            <div className="wi-grid-2">
              {sections.map((section) => {
                const rows = (aggregate.data?.[section.key] || []) as Row[];
                return (
                  <Card key={section.key}>
                    <div
                      className="wi-actions"
                      style={{ justifyContent: "space-between" }}
                    >
                      <h2>{section.title}</h2>
                      <Badge>
                        {aggregate.data
                          ? `${rows.length} gekoppeld`
                          : "Onbekend"}
                      </Badge>
                    </div>
                    <details className="wi-details">
                      <summary>Gekoppelde onderdelen bekijken</summary>
                      {rows.length ? (
                        <div className="wi-stack">
                          {rows.map((row, index) => {
                            const evidence = documentEvidence(row);
                            const weld = section.key === "welds";
                            return (
                              <div
                                className="wi-file-row"
                                key={String(row.id || index)}
                              >
                                <span>
                                  <strong>{itemName(row, section.key)}</strong>
                                  {row.valid_until ? (
                                    <small className="wi-muted">
                                      {" "}
                                      · geldig t/m {String(row.valid_until)}
                                    </small>
                                  ) : null}
                                </span>
                                {weld ? (
                                  <InspectionStatus
                                    value={inspectionOutcomeForWeld(
                                      row,
                                      inspections,
                                    )}
                                  />
                                ) : section.key === "inspections" ? (
                                  <InspectionStatus
                                    value={
                                      row.overall_status ||
                                      row.result ||
                                      row.status
                                    }
                                  />
                                ) : (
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
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="wi-muted">
                          Nog geen gekoppelde onderdelen.
                        </p>
                      )}
                    </details>
                    {!support ? (
                      <Link to={section.to}>
                        Open {section.title.toLowerCase()}
                      </Link>
                    ) : null}
                    {writable &&
                    (section.key === "wps" ||
                      section.key === "materials" ||
                      section.key === "welders") ? (
                      <Button
                        variant="secondary"
                        onClick={() =>
                          setSourceKind(section.key as ProjectSourceKind)
                        }
                      >
                        Koppelingen beheren
                      </Button>
                    ) : null}
                  </Card>
                );
              })}
            </div>
          )}
        </>
      ) : null}
      {sourceKind ? (
        <ProjectSourceLinksModal
          projectId={projectId}
          projectName={String(project.data?.name || "Dit project")}
          kind={sourceKind}
          onClose={() => setSourceKind(null)}
        />
      ) : null}
      <Modal
        open={releaseOpen}
        onClose={() => !busy && setReleaseOpen(false)}
        title="Dossier formeel vrijgeven"
      >
        <div className="wi-workflow-body">
          <p>
            Je geeft de beoordeelde bronversie van{" "}
            {String(project.data?.name || "dit project")} vrij. Je identiteit en
            het tijdstip worden bij deze vrijgave vastgelegd.
          </p>
          {error ? <Message tone="error">{error}</Message> : null}
          <DetailList
            items={[
              ["Beoordeling", state?.latest_review?.id || "Niet beschikbaar"],
              ["Bronversie", state?.revision || "Niet beschikbaar"],
            ]}
          />
          <label className="wi-field">
            Toelichting bij vrijgave
            <textarea
              value={releaseReason}
              disabled={busy}
              onChange={(e) => setReleaseReason(e.target.value)}
            />
          </label>
          <div className="wi-actions">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setReleaseOpen(false)}
            >
              Annuleren
            </Button>
            <Button
              disabled={
                busy || stale || !state?.can_release || !releaseReason.trim()
              }
              onClick={release}
            >
              {busy ? "Vrijgeven…" : "Vrijgave bevestigen"}
            </Button>
          </div>
        </div>
      </Modal>
    </MobilePageScaffold>
  );
}
