import { ConfirmDialog } from "@/components/confirm-dialog/ConfirmDialog";
import { invalidateProjectWorkflow } from "@/features/mobile/workflowCache";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
  useBlocker,
} from "react-router-dom";
import {
  getSafeWeldInspection,
  saveSafeWeldInspection,
  type EvidenceInspectionItem,
  type EvidenceInspectionRun,
} from "@/api/inspectionRuntime";
import { ApiError } from "@/api/client";
import { getProject } from "@/api/projects";
import { getWeld, uploadWeldEvidence } from "@/api/welds";
import { useAccess } from "@/hooks/useAccess";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { MobilePageScaffold } from "@/features/mobile/MobilePageScaffold";
import {
  DetailList,
  InspectionStatus,
  Message,
  Metric,
  ResourceState,
  dateTime,
} from "@/features/mobile/WorkflowUI";
import {
  dispatchAppRefresh,
  normalizeApiError,
} from "@/features/mobile/mobile-utils";
import { UploadQueuePanel } from "@/features/mobile/UploadQueuePanel";
import { useUploadQueue } from "@/features/mobile/uploadQueue";
import {
  inspectionOverall,
  normalizeInspectionResult,
} from "./inspectionEvidence";
import {
  criterionKey,
  inspectionItems,
  inspectionValidation,
  mergeReviewedInspection,
} from "./inspectionFormModel";
import { WeldEvidencePanel } from "./WeldEvidencePanel";
import { useSupportReadScope } from "@/features/mobile/WorkflowUI";
import { InspectionRepairPanel } from "./InspectionRepairPanel";

export function WeldInspectionDetailPage() {
  const { projectId = "", weldId = "" } = useParams();
  return (
    <InspectionForm
      key={`${projectId}:${weldId}`}
      projectId={projectId}
      weldId={weldId}
    />
  );
}
function InspectionForm({
  projectId,
  weldId,
}: {
  projectId: string;
  weldId: string;
}) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const writable = useAccess("welds.write");
  const support = useSupportReadScope();
  const [params, setParams] = useSearchParams();
  const uploads = useUploadQueue();
  const hasPendingUploads = uploads.pending > 0;
  const lock = useRef(false);
  const dirtyRef = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      (dirtyRef.current || hasPendingUploads) &&
      currentLocation.pathname !== nextLocation.pathname,
  );
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => getProject(projectId),
  });
  const weld = useQuery({
    queryKey: ["weld", projectId, weldId],
    queryFn: async () =>
      (await getWeld(projectId, weldId)) as Record<string, unknown>,
  });
  const query = useQuery({
    queryKey: ["inspection", projectId, weldId],
    queryFn: () =>
      getSafeWeldInspection(projectId, weldId, {
        allowTemplateLookup: !support,
      }),
    refetchOnWindowFocus: false,
  });
  const [run, setRun] = useState<EvidenceInspectionRun | null>(null);
  const [items, setItems] = useState<EvidenceInspectionItem[]>([]);
  const [notes, setNotes] = useState("");
  const [selected, setSelected] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState<EvidenceInspectionRun | null>(null);
  const [keepLocal, setKeepLocal] = useState<string[]>([]);
  const [keepNotes, setKeepNotes] = useState(false);
  const applyRun = useCallback(
    (next: EvidenceInspectionRun) => {
      const rows = inspectionItems(next);
      setRun(next);
      setItems(rows);
      setNotes(next.notes || "");
      setSelected((value) =>
        rows.some((item) => criterionKey(item) === value)
          ? value
          : rows[0]
            ? criterionKey(rows[0])
            : "",
      );
      dirtyRef.current = false;
      setDirty(false);
      cache.setQueryData(["inspection", projectId, weldId], next);
    },
    [cache, projectId, weldId],
  );
  useEffect(() => {
    if (!run && query.data) applyRun(query.data);
  }, [query.data, run, applyRun]);
  useEffect(() => {
    if (!dirty && !hasPendingUploads) return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, hasPendingUploads]);
  const current =
    items.find((item) => criterionKey(item) === selected) || items[0];
  const completed = items.filter((item) =>
    ["conform", "not_conform", "not_applicable"].includes(
      normalizeInspectionResult(item.result),
    ),
  ).length;
  const issues = inspectionValidation(items);
  const repairView = params.get("view") === "repair";
  function patch(changes: Partial<EvidenceInspectionItem>) {
    if (!writable || !current) return;
    setItems((rows) =>
      rows.map((item) =>
        criterionKey(item) === criterionKey(current)
          ? { ...item, ...changes }
          : item,
      ),
    );
    dirtyRef.current = true;
    setDirty(true);
    setMessage("");
  }
  async function save(close = false) {
    if (!writable || !run || lock.current || conflict) return;
    if (issues.length) {
      setSelected(issues[0].key);
      setError(issues[0].message);
      return;
    }
    if (run.persisted && !run.revision) {
      setError(
        "De opgeslagen inspectie heeft geen versie. Laad de actuele serverversie voordat je verdergaat.",
      );
      return;
    }
    lock.current = true;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = await saveSafeWeldInspection(projectId, weldId, {
        expected_revision: run.revision,
        results: items,
        remarks: notes,
        notes,
        template_id: run.template_id,
      });
      applyRun(saved);
      await invalidateProjectWorkflow(cache, projectId);
      await cache.invalidateQueries({ queryKey: ["work-queue"] });
      await cache.invalidateQueries({
        queryKey: ["inspection-history", projectId, weldId],
      });
      dispatchAppRefresh({
        scope: "welds",
        projectId,
        weldId,
        reason: "inspection-saved",
      });
      setMessage(
        "Inspectie opgeslagen. De resultaten en het bewijs zijn vastgelegd.",
      );
      if (close) navigate(`/projecten/${projectId}/lassen`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setError(
          "Deze inspectie is inmiddels door iemand anders gewijzigd. Vergelijk beide versies voordat je verdergaat.",
        );
        try {
          const latest = await getSafeWeldInspection(projectId, weldId);
          setConflict(latest);
          setKeepLocal([]);
          setKeepNotes(false);
        } catch {
          setError(
            "Versieconflict. De nieuwe serverversie kon niet worden geladen. Je lokale invoer is behouden. Probeer opnieuw.",
          );
        }
      } else
        setError(
          normalizeApiError(e, "Opslaan mislukt. Je invoer blijft behouden."),
        );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  async function upload() {
    if (!writable || lock.current) return;
    lock.current = true;
    setSaving(true);
    try {
      const success = await uploads.run((file) =>
        uploadWeldEvidence(projectId, weldId, file),
      );
      await cache.invalidateQueries({
        queryKey: ["weld-attachments", projectId, weldId],
      });
      if (!success)
        setError(
          "Enkele bestanden zijn niet opgeslagen. Je kunt deze uploads hervatten.",
        );
      else
        setMessage(
          "Bewijs geüpload. Selecteer de bestanden bij het bijbehorende controlepunt.",
        );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  function resolveConflict() {
    if (!conflict) return;
    const merged = mergeReviewedInspection(conflict, items, keepLocal);
    const nextNotes = keepNotes ? notes : conflict.notes || "";
    setRun(conflict);
    setItems(merged);
    setNotes(nextNotes);
    setConflict(null);
    dirtyRef.current = keepLocal.length > 0 || keepNotes;
    setDirty(dirtyRef.current);
    setError("");
    setMessage(
      keepLocal.length || keepNotes
        ? "Je gekozen invoer is overgenomen op de actuele versie. Controleer en sla opnieuw op."
        : "De actuele serverversie is geladen.",
    );
  }
  const inspector =
    run?.inspector && typeof run.inspector === "object"
      ? String(
          (run.inspector as Record<string, unknown>).name ||
            (run.inspector as Record<string, unknown>).full_name ||
            "",
        )
      : String(run?.inspector || "");
  return (
    <MobilePageScaffold
      title={`Inspectie ${String(weld.data?.weld_no || weld.data?.weld_number || "")}`}
      subtitle={String(
        project.data?.name ||
          "Beoordeel de controlepunten en leg het bewijs vast.",
      )}
      backTo={`/projecten/${projectId}/lassen`}
      rightSlot={
        <Link
          className="btn btn-secondary"
          to={`/projecten/${projectId}/lassen/${weldId}/bewerken`}
        >
          Lasgegevens
        </Link>
      }
    >
      <ResourceState
        loading={!run && query.isPending}
        error={!run ? query.error : undefined}
        onRetry={() => query.refetch()}
      >
        {run ? (
          <>
            <div className="wi-grid-3 wi-inspection-metrics">
              <Metric
                label="Beoordeelde controlepunten"
                value={`${completed} / ${items.length}`}
                note={
                  run.persisted
                    ? "Opgeslagen inspectie"
                    : "Nieuwe inspectie · nog niet opgeslagen"
                }
              />
              <Metric
                label="Inspectieresultaat"
                value={<InspectionStatus value={inspectionOverall(items)} />}
                note={
                  dirty
                    ? "Niet-opgeslagen wijzigingen"
                    : "Gebaseerd op controlepunten"
                }
              />
              <Metric
                label="Laatste opslag"
                value={
                  run.updated_at || run.inspected_at
                    ? dateTime(run.updated_at || run.inspected_at)
                    : "Nog niet opgeslagen"
                }
                note={inspector || "Inspecteur nog niet vastgelegd"}
              />
            </div>
            <nav className="wi-tabs" aria-label="Inspectieonderdelen">
              <button
                type="button"
                className={!repairView ? "active" : ""}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.delete("view");
                  setParams(next);
                }}
              >
                Controlepunten
              </button>
              <button
                type="button"
                className={repairView ? "active" : ""}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.set("view", "repair");
                  setParams(next);
                }}
              >
                Herstel en historie
              </button>
            </nav>
            {!writable ? (
              <Message>Je bekijkt deze inspectie alleen-lezen.</Message>
            ) : null}
            {error ? <Message tone="error">{error}</Message> : null}
            {message ? <Message tone="success">{message}</Message> : null}
            {conflict ? (
              <Card>
                <h2>Wijzigingen vergelijken</h2>
                <p>
                  De serverversie blijft leidend. Selecteer alleen de lokale
                  beoordelingen die je na vergelijking opnieuw wilt toepassen.
                </p>
                <div className="wi-table-wrap">
                  <table className="wi-table">
                    <thead>
                      <tr>
                        <th>Controlepunt</th>
                        <th>Jouw invoer</th>
                        <th>Actuele serverversie</th>
                        <th>Lokale invoer behouden</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inspectionItems(conflict).map((server) => {
                        const key = criterionKey(server);
                        const local = items.find(
                          (item) => criterionKey(item) === key,
                        );
                        return (
                          <tr key={key}>
                            <td>{server.label}</td>
                            <td>
                              <InspectionStatus value={local?.result} />
                              <small>
                                {local?.comment || "Geen opmerking"}
                              </small>
                              <small>
                                Waarde: {local?.measured_value || "—"} · bewijs:{" "}
                                {local?.evidence_attachment_ids?.length || 0}
                              </small>
                            </td>
                            <td>
                              <InspectionStatus value={server.result} />
                              <small>
                                {server.comment || "Geen opmerking"}
                              </small>
                              <small>
                                Waarde: {server.measured_value || "—"} · bewijs:{" "}
                                {server.evidence_attachment_ids?.length || 0}
                              </small>
                            </td>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`Lokale beoordeling ${server.label} behouden`}
                                checked={keepLocal.includes(key)}
                                onChange={(e) =>
                                  setKeepLocal((current) =>
                                    e.target.checked
                                      ? [...current, key]
                                      : current.filter(
                                          (value) => value !== key,
                                        ),
                                  )
                                }
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p>Actuele algemene opmerkingen: {conflict.notes || "Geen"}</p>
                <label className="wi-checkbox">
                  <input
                    type="checkbox"
                    checked={keepNotes}
                    onChange={(e) => setKeepNotes(e.target.checked)}
                  />{" "}
                  Mijn algemene opmerkingen behouden: {notes || "Geen"}
                </label>
                <Button onClick={resolveConflict}>
                  Vergelijking bevestigen
                </Button>
              </Card>
            ) : null}
            {repairView ? (
              <InspectionRepairPanel
                projectId={projectId}
                weldId={weldId}
                run={run}
                onUpdated={applyRun}
                dirty={dirty}
                onInspect={() => {
                  const next = new URLSearchParams(params);
                  next.delete("view");
                  setParams(next);
                  setMessage(
                    "Herinspectie gestart. Beoordeel de betreffende controlepunten opnieuw.",
                  );
                }}
              />
            ) : items.length ? (
              <div className="wi-inspection-layout">
                <Card>
                  <label className="wi-field wi-mobile-criterion-select">
                    Controlepunt
                    <select
                      value={criterionKey(current)}
                      onChange={(e) => setSelected(e.target.value)}
                    >
                      {items.map((item, index) => (
                        <option
                          key={criterionKey(item)}
                          value={criterionKey(item)}
                        >
                          {index + 1}. {item.label} ·{" "}
                          {normalizeInspectionResult(item.result) ===
                          "uninspected"
                            ? "Nog beoordelen"
                            : normalizeInspectionResult(item.result) ===
                                "conform"
                              ? "Conform"
                              : normalizeInspectionResult(item.result) ===
                                  "not_conform"
                                ? "Niet conform"
                                : "In controle"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="wi-desktop-criteria">
                    <h2>Controlepunten</h2>
                    <div
                      className="wi-progress"
                      aria-label={`${completed} van ${items.length} beoordeeld`}
                    >
                      <span
                        style={{
                          width: `${items.length ? (completed / items.length) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <div className="wi-criteria">
                      {items.map((item, index) => (
                        <button
                          className="wi-criterion"
                          type="button"
                          key={criterionKey(item)}
                          aria-pressed={
                            criterionKey(current) === criterionKey(item)
                          }
                          onClick={() => setSelected(criterionKey(item))}
                        >
                          <span>
                            <strong>
                              {index + 1}. {item.label}
                            </strong>
                            <small>
                              {item.group || "Inspectie"}
                              {item.required ? " · Verplicht" : ""}
                            </small>
                          </span>
                          <InspectionStatus value={item.result} />
                        </button>
                      ))}
                    </div>
                  </div>
                </Card>
                <div className="wi-stack">
                  <Card>
                    <h2>{current.label}</h2>
                    <p className="wi-muted">
                      {current.norm_reference ||
                        current.norm_code ||
                        "Geen normverwijzing vastgelegd"}
                    </p>
                    {current.help_text ? <p>{current.help_text}</p> : null}
                    <div className="wi-result-buttons">
                      {[
                        ["conform", "Conform"],
                        ["not_conform", "Niet conform"],
                        ["in_control", "In controle"],
                        ...(current.allow_na
                          ? [["not_applicable", "N.v.t."]]
                          : []),
                        ["uninspected", "Niet gecontroleerd"],
                      ].map(([value, title]) => (
                        <Button
                          key={value}
                          variant={
                            value === normalizeInspectionResult(current.result)
                              ? "primary"
                              : "secondary"
                          }
                          disabled={saving || !writable || Boolean(conflict)}
                          aria-pressed={
                            value === normalizeInspectionResult(current.result)
                          }
                          onClick={() => patch({ result: value })}
                        >
                          {title}
                        </Button>
                      ))}
                    </div>
                    <div className="wi-form-grid">
                      <label className="wi-field">
                        Gemeten waarde
                        <Input
                          value={current.measured_value || ""}
                          disabled={saving || !writable}
                          onChange={(e) =>
                            patch({ measured_value: e.target.value })
                          }
                          placeholder={
                            current.unit
                              ? `Waarde in ${current.unit}`
                              : "Waarde"
                          }
                        />
                      </label>
                      <label className="wi-field">
                        Eenheid
                        <Input
                          value={current.unit || ""}
                          disabled={saving || !writable}
                          onChange={(e) => patch({ unit: e.target.value })}
                        />
                      </label>
                      <label className="wi-field wi-span-full">
                        Toelichting / afwijking
                        <textarea
                          value={current.comment || ""}
                          disabled={saving || !writable}
                          onChange={(e) => patch({ comment: e.target.value })}
                          placeholder={
                            current.result === "not_applicable"
                              ? "Motiveer waarom dit controlepunt niet van toepassing is."
                              : "Leg de waarneming of afwijking vast."
                          }
                        />
                      </label>
                    </div>
                    {issues
                      .filter((issue) => issue.key === criterionKey(current))
                      .map((issue) => (
                        <Message key={issue.message} tone="warning">
                          {issue.message}
                        </Message>
                      ))}
                    <h3>Bewijs bij dit controlepunt</h3>
                    <div className="wi-actions">
                      {current.requires_photo ? (
                        <Badge tone="info">Foto verplicht</Badge>
                      ) : null}
                      {current.requires_document ? (
                        <Badge tone="info">Document verplicht</Badge>
                      ) : null}
                    </div>
                    <WeldEvidencePanel
                      projectId={projectId}
                      weldId={weldId}
                      selected={current.evidence_attachment_ids || []}
                      onSelect={
                        writable && !saving
                          ? (ids) => patch({ evidence_attachment_ids: ids })
                          : undefined
                      }
                    />
                    <UploadQueuePanel
                      entries={uploads.entries}
                      onAdd={uploads.add}
                      onRemove={uploads.remove}
                      busy={saving || !writable}
                    />
                    {uploads.pending ? (
                      <Button
                        variant="secondary"
                        disabled={saving || !writable}
                        onClick={upload}
                      >
                        Bewijs uploaden
                      </Button>
                    ) : null}
                    <div className="wi-actions">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          const index = items.indexOf(current);
                          setSelected(
                            criterionKey(items[Math.max(0, index - 1)]),
                          );
                        }}
                        disabled={items.indexOf(current) === 0}
                      >
                        Vorige controle
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => {
                          const index = items.indexOf(current);
                          setSelected(
                            criterionKey(
                              items[Math.min(items.length - 1, index + 1)],
                            ),
                          );
                        }}
                        disabled={items.indexOf(current) === items.length - 1}
                      >
                        Volgende controle
                      </Button>
                    </div>
                  </Card>
                  <Card>
                    <label className="wi-field">
                      Algemene opmerkingen
                      <textarea
                        value={notes}
                        disabled={saving || !writable}
                        onChange={(e) => {
                          setNotes(e.target.value);
                          dirtyRef.current = true;
                          setDirty(true);
                        }}
                      />
                    </label>
                    <DetailList
                      items={[
                        [
                          "Template",
                          run.template_name ||
                            run.template_code ||
                            run.template_id ||
                            "Niet gekoppeld",
                        ],
                        ["Versie", run.template_version || "Niet vastgelegd"],
                        [
                          "Inspectierevisie",
                          run.revision
                            ? run.revision.slice(0, 16)
                            : "Nieuwe inspectie",
                        ],
                      ]}
                    />
                  </Card>
                </div>
              </div>
            ) : (
              <Card>
                <h2>Geen controlepunten beschikbaar</h2>
                <p>
                  Koppel het juiste inspectietemplate aan de las. Er wordt geen
                  resultaat toegekend zolang controlepunten ontbreken.
                </p>
                <Link
                  className="btn btn-primary"
                  to={`/projecten/${projectId}/lassen/${weldId}/bewerken`}
                >
                  Template koppelen
                </Link>
              </Card>
            )}
            <div className="wi-sticky-actions">
              <span className="wi-muted">
                {dirty
                  ? "Niet-opgeslagen wijzigingen"
                  : run.persisted
                    ? "Opgeslagen versie"
                    : "Nog niet opgeslagen"}
              </span>
              <div className="wi-actions">
                <Button
                  variant="secondary"
                  disabled={
                    saving ||
                    !writable ||
                    !items.length ||
                    Boolean(conflict) ||
                    uploads.pending > 0
                  }
                  onClick={() => save(false)}
                >
                  {saving ? "Opslaan…" : "Tussentijds opslaan"}
                </Button>
                <Button
                  disabled={
                    saving ||
                    !writable ||
                    !items.length ||
                    Boolean(conflict) ||
                    uploads.pending > 0
                  }
                  onClick={() => save(true)}
                >
                  Opslaan en sluiten
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </ResourceState>
      <ConfirmDialog
        open={blocker.state === "blocked"}
        title="Niet-opgeslagen inspectie"
        description="Bij verlaten gaan niet-opgeslagen wijzigingen en de lokale uploadselectie verloren. Reeds geüploade bestanden blijven bewaard. Wil je deze pagina verlaten?"
        confirmLabel="Verlaten zonder opslaan"
        danger
        onConfirm={() => {
          dirtyRef.current = false;
          if (blocker.state === "blocked") blocker.proceed();
        }}
        onClose={() => {
          if (blocker.state === "blocked") blocker.reset();
        }}
      />
    </MobilePageScaffold>
  );
}
