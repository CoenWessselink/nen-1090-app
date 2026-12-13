import { PlanningReturn } from './PlanningReturn';
import { t, useLanguage } from '@/i18n';
import { builtinTemplateText, builtinItemText } from '@/utils/builtinTemplatePresentation';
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
import { getProject, getProjectWelds } from "@/api/projects";
import { getWeld } from "@/api/welds";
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
  ProjectTabs,
  ResourceState,
  dateTime,
} from "@/features/mobile/WorkflowUI";
import {
  dispatchAppRefresh,
  normalizeApiError,
} from "@/features/mobile/mobile-utils";
import { useCriterionEvidence } from "./useCriterionEvidence";
import { CriterionEvidenceCapture } from "./CriterionEvidenceCapture";
import { nextWeldDestination, worklistPath, worklistSearch } from "./weldWorklistModel";
import "./weld-flow.css";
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
  useLanguage();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const writable = useAccess("welds.write");
  const canReturn = useAccess("planning.return");
  const support = useSupportReadScope();
  const [params, setParams] = useSearchParams();
  const uploads = useCriterionEvidence(projectId, weldId, (key, ids) => {
    setItems(rows => rows.map(item => criterionKey(item) === key
      ? { ...item, evidence_attachment_ids: [...new Set([...(item.evidence_attachment_ids || []), ...ids])] }
      : item));
    dirtyRef.current = true;
    setDirty(true);
    setMessage("");
  });
  const listParams = worklistSearch(params.get("list"));
  const returnPath = worklistPath(projectId, listParams);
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
  const [planningSave, setPlanningSave] = useState<{
    projectId: string; weldId: string; revision: string; hash: string;
  } | null>(null);
  const [items, setItems] = useState<EvidenceInspectionItem[]>([]);
  const [notes, setNotes] = useState("");
  const [selected, setSelected] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = saving || uploads.busy;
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
  const pendingRequired = items.filter(item => item.required !== false && !["conform", "not_conform", "not_applicable"].includes(normalizeInspectionResult(item.result)));
  const repairView = params.get("view") === "repair";
  function patch(changes: Partial<EvidenceInspectionItem>) {
    if (!writable || !current || busy || conflict) return;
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
  async function save(advance = false) {
    if (!writable || !run || lock.current || conflict || uploads.busy || uploads.pending) return;
    if (advance && pendingRequired.length) {
      setSelected(criterionKey(pendingRequired[0]));
      setError(t("Beoordeel eerst alle verplichte controlepunten. Tussentijds opslaan blijft mogelijk."));
      return;
    }
    if (issues.length) {
      setSelected(issues[0].key);
      setError(issues[0].message);
      return;
    }
    if (run.persisted && !run.revision) {
      setError(
        t("De opgeslagen inspectie heeft geen versie. Laad de actuele serverversie voordat je verdergaat."),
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
      if (!advance && saved.revision && !support) {
        setPlanningSave({projectId, weldId, revision: saved.revision, hash: window.location.hash});
      }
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
        t("Inspectie opgeslagen. De resultaten en het bewijs zijn vastgelegd."),
      );
      if (advance) {
        try {
          const refreshed = await cache.fetchQuery({
            queryKey: ["project-welds", projectId],
            queryFn: () => getProjectWelds(projectId),
            staleTime: 0,
          });
          navigate(nextWeldDestination(projectId, weldId, refreshed.items, listParams));
        } catch {
          setError(t("De inspectie is opgeslagen. De volgende las kon niet worden geladen. Open de werklijst om verder te gaan."));
        }
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setError(
          t("Deze inspectie is inmiddels door iemand anders gewijzigd. Vergelijk beide versies voordat je verdergaat."),
        );
        try {
          const latest = await getSafeWeldInspection(projectId, weldId);
          setConflict(latest);
          setKeepLocal([]);
          setKeepNotes(false);
        } catch {
          setError(
            t("Versieconflict. De nieuwe serverversie kon niet worden geladen. Je lokale invoer is behouden. Probeer opnieuw."),
          );
        }
      } else
        setError(
          normalizeApiError(e, t("Opslaan mislukt. Je invoer blijft behouden.")),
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
        ? t("Je gekozen invoer is overgenomen op de actuele versie. Controleer en sla opnieuw op.")
        : t("De actuele serverversie is geladen."),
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
      className="wi-inspection-page"
      title={t("Inspectie {value0}", { value0: String(weld.data?.weld_no || weld.data?.weld_number || "") })}
      subtitle={[String(
        project.data?.name ||
          t("Beoordeel de controlepunten en leg het bewijs vast."),
      ), String(weld.data?.location || "")].filter(Boolean).join(" · ")}
      backTo={returnPath}
      rightSlot={
        <Link
          className="btn btn-secondary"
          to={`/projecten/${projectId}/lassen/${weldId}/bewerken${listParams.size ? `?list=${encodeURIComponent(listParams.toString())}` : ""}`}
        >{t("Lasgegevens")}</Link>
      }
    >
      <ProjectTabs projectId={projectId} active="lassen" />
      <ResourceState
        loading={!run && query.isPending}
        error={!run ? query.error : undefined}
        onRetry={() => query.refetch()}
      >
        {run ? (
          <>
            {!support && writable && canReturn && <PlanningReturn projectId={projectId} weldId={weldId}
              disabled={dirty || busy || hasPendingUploads || Boolean(conflict)}
              saved={planningSave} canRequest={writable && !busy && !conflict} />}
            <div className="wi-inspection-context">
              <strong>{String(project.data?.name || "")}</strong><span> / </span>
              <strong>{String(weld.data?.weld_no || weld.data?.weld_number || "")}</strong>
              <span>{String(weld.data?.location || "")}</span>
              <span>{builtinTemplateText(run, "name", run.template_name || run.template_code || t("Template niet gekoppeld"))}{run.template_version ? ` · v${run.template_version}` : ""}</span>
              <Link to={returnPath}>{t("Terug naar werklijst")}</Link>
            </div>
            <div className="wi-grid-3 wi-inspection-metrics">
              <Metric
                label={t("Beoordeelde controlepunten")}
                value={`${completed} / ${items.length}`}
                note={
                  run.persisted
                    ? t("Opgeslagen inspectie")
                    : t("Nieuwe inspectie · nog niet opgeslagen")
                }
              />
              <Metric
                label={t("Inspectieresultaat")}
                value={<InspectionStatus value={inspectionOverall(items)} />}
                note={
                  dirty
                    ? t("Niet-opgeslagen wijzigingen")
                    : t("Gebaseerd op controlepunten")
                }
              />
              <Metric
                label={t("Laatste opslag")}
                value={
                  run.updated_at || run.inspected_at
                    ? dateTime(run.updated_at || run.inspected_at)
                    : t("Nog niet opgeslagen")
                }
                note={inspector || t("Inspecteur nog niet vastgelegd")}
              />
            </div>
            <nav className="wi-tabs" aria-label={t("Inspectieonderdelen")}>
              <button
                type="button"
                className={!repairView ? "active" : ""}
                disabled={busy || Boolean(conflict)}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.delete("view");
                  setParams(next);
                }}
              >{t("Controlepunten")}</button>
              <button
                type="button"
                className={repairView ? "active" : ""}
                disabled={busy || hasPendingUploads || Boolean(conflict)}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.set("view", "repair");
                  setParams(next);
                }}
              >{t("Herstel en historie")}</button>
            </nav>
            {!writable ? (
              <Message>{t("Je bekijkt deze inspectie alleen-lezen.")}</Message>
            ) : null}
            {error ? <Message tone="error">{error}</Message> : null}
            {message ? <Message tone="success">{message}</Message> : null}
            {conflict ? (
              <Card>
                <h2>{t("Wijzigingen vergelijken")}</h2>
                <p>{t("De serverversie blijft leidend. Selecteer alleen de lokale beoordelingen die je na vergelijking opnieuw wilt toepassen.")}</p>
                <div className="wi-table-wrap">
                  <table className="wi-table">
                    <thead>
                      <tr>
                        <th>{t("Controlepunt")}</th>
                        <th>{t("Jouw invoer")}</th>
                        <th>{t("Actuele serverversie")}</th>
                        <th>{t("Lokale invoer behouden")}</th>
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
                                {local?.comment || t("Geen opmerking")}
                              </small>
                              <small>{t("Waarde: ")}{local?.measured_value || "—"}{t(" · bewijs:")}{" "}
                                {local?.evidence_attachment_ids?.length || 0}
                              </small>
                            </td>
                            <td>
                              <InspectionStatus value={server.result} />
                              <small>
                                {server.comment || t("Geen opmerking")}
                              </small>
                              <small>{t("Waarde: ")}{server.measured_value || "—"}{t(" · bewijs:")}{" "}
                                {server.evidence_attachment_ids?.length || 0}
                              </small>
                            </td>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={t("Lokale beoordeling {value0} behouden", { value0: server.label })}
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
                <p>{t("Actuele algemene opmerkingen: ")}{conflict.notes || t("Geen")}</p>
                <label className="wi-checkbox">
                  <input
                    type="checkbox"
                    checked={keepNotes}
                    onChange={(e) => setKeepNotes(e.target.checked)}
                  />{" "}{t("Mijn algemene opmerkingen behouden: ")}{notes || t("Geen")}
                </label>
                <Button onClick={resolveConflict}>{t("Vergelijking bevestigen")}</Button>
              </Card>
            ) : null}
            {repairView ? (
              <InspectionRepairPanel
                projectId={projectId}
                weldId={weldId}
                run={run}
                onUpdated={applyRun}
                dirty={dirty || busy || hasPendingUploads || Boolean(conflict)}
                onInspect={() => {
                  const next = new URLSearchParams(params);
                  next.delete("view");
                  setParams(next);
                  setMessage(
                    t("Herinspectie gestart. Beoordeel de betreffende controlepunten opnieuw."),
                  );
                }}
              />
            ) : items.length ? (
              <div className="wi-inspection-layout">
                <Card>
                  <label className="wi-field wi-mobile-criterion-select">{t("Controlepunt")}<select
                      value={criterionKey(current)}
                      onChange={(e) => setSelected(e.target.value)}
                    >
                      {items.map((item, index) => (
                        <option
                          key={criterionKey(item)}
                          value={criterionKey(item)}
                        >
                          {index + 1}. {builtinItemText(run.template_presentation, item, "label", item.label)} ·{" "}
                          {normalizeInspectionResult(item.result) ===
                          "uninspected"
                            ? t("Nog beoordelen")
                            : normalizeInspectionResult(item.result) ===
                                "conform"
                              ? t("Conform")
                              : normalizeInspectionResult(item.result) ===
                                  "not_conform"
                                ? t("Niet conform")
                                : t("In controle")}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="wi-desktop-criteria">
                    <h2>{t("Controlepunten")}</h2>
                    <div
                      className="wi-progress"
                      aria-label={t("{value0} van {value1} beoordeeld", { value0: completed, value1: items.length })}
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
                              {index + 1}. {builtinItemText(run.template_presentation, item, "label", item.label)}
                            </strong>
                            <small>
                              {builtinItemText(run.template_presentation, item, "group", item.group || t("Inspectie"))}
                              {item.required ? t(" · Verplicht") : ""}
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
                    <h2>{builtinItemText(run.template_presentation, current, "label", current.label)}</h2>
                    <p className="wi-muted">
                      {current.norm_reference ||
                        current.norm_code ||
                        t("Geen normverwijzing vastgelegd")}
                    </p>
                    {current.help_text ? <p>{builtinItemText(run.template_presentation, current, "help_text", current.help_text)}</p> : null}
                    {writable ? (
                      <>
                        <div className="wi-result-buttons">
                          {[
                            ["conform", t("Conform")],
                            ["not_conform", t("Niet conform")],
                            ["in_control", t("In controle")],
                            ...(current.allow_na
                              ? [["not_applicable", t("N.v.t.")]]
                              : []),
                            ["uninspected", t("Niet gecontroleerd")],
                          ].map(([value, title]) => (
                            <Button
                              key={value}
                              variant={
                                value === normalizeInspectionResult(current.result)
                                  ? "primary"
                                  : "secondary"
                              }
                              disabled={busy || hasPendingUploads || Boolean(conflict)}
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
                          <label className="wi-field">{t("Gemeten waarde")}<Input
                              value={current.measured_value || ""}
                              disabled={busy || Boolean(conflict)}
                              onChange={(e) =>
                                patch({ measured_value: e.target.value })
                              }
                              placeholder={
                                current.unit
                                  ? t("Waarde in {value0}", { value0: current.unit })
                                  : t("Waarde")
                              }
                            />
                          </label>
                          <label className="wi-field">{t("Eenheid")}<Input
                              value={current.unit || ""}
                              disabled={busy || Boolean(conflict)}
                              onChange={(e) => patch({ unit: e.target.value })}
                            />
                          </label>
                          <label className="wi-field wi-span-full">{t("Toelichting / afwijking")}<textarea
                              value={current.comment || ""}
                              disabled={busy || Boolean(conflict)}
                              onChange={(e) => patch({ comment: e.target.value })}
                              placeholder={
                                current.result === "not_applicable"
                                  ? t("Motiveer waarom dit controlepunt niet van toepassing is.")
                                  : t("Leg de waarneming of afwijking vast.")
                              }
                            />
                          </label>
                        </div>
                      </>
                    ) : (
                      <DetailList items={[
                        [t("Resultaat"), <InspectionStatus value={current.result} />],
                        [t("Gemeten waarde"), current.measured_value],
                        [t("Eenheid"), current.unit],
                        [t("Toelichting / afwijking"), current.comment],
                      ]} />
                    )}
                    {issues
                      .filter((issue) => issue.key === criterionKey(current))
                      .map((issue) => (
                        <Message key={issue.message} tone="warning">
                          {issue.message}
                        </Message>
                      ))}
                    <h3>{t("Bewijs bij dit controlepunt")}</h3>
                    <div className="wi-actions">
                      {current.requires_photo ? (
                        <Badge tone="info">{t("Foto verplicht")}</Badge>
                      ) : null}
                      {current.requires_document ? (
                        <Badge tone="info">{t("Document verplicht")}</Badge>
                      ) : null}
                    </div>
                    {writable && (
                      <CriterionEvidenceCapture
                        entries={uploads.entries}
                        displayLabel={entry => builtinItemText(run.template_presentation, items.find(item => criterionKey(item) === entry.criterion), "label", entry.label)}
                        disabled={saving || Boolean(conflict)}
                        busy={uploads.busy}
                        onAdd={files => void uploads.add(files, criterionKey(current), current.label || current.code)}
                        onRetry={() => void uploads.retry()}
                        onRemove={uploads.remove}
                      />
                    )}
                    <details className="wi-weld-defaults">
                      <summary>{writable ? t("Bestaand bewijs kiezen") : t("Bewijs bij dit controlepunt")} · {current.evidence_attachment_ids?.length || 0} {t("geselecteerd")}</summary>
                      <WeldEvidencePanel
                        projectId={projectId}
                        weldId={weldId}
                        selected={current.evidence_attachment_ids || []}
                        onlySelected={!writable}
                        onSelect={writable && !busy && !conflict ? ids => patch({ evidence_attachment_ids: ids }) : undefined}
                      />
                    </details>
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
                      >{t("Vorige controle")}</Button>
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
                      >{t("Volgende controle")}</Button>
                    </div>
                  </Card>
                  <Card>
                    {writable ? (
                      <label className="wi-field">{t("Algemene opmerkingen")}<textarea
                          value={notes}
                          disabled={busy || Boolean(conflict)}
                          onChange={(e) => {
                            setNotes(e.target.value);
                            dirtyRef.current = true;
                            setDirty(true);
                          }}
                        />
                      </label>
                    ) : <DetailList items={[[t("Algemene opmerkingen"), notes]]} />}
                    <details className="wi-inspection-source-details">
                      <summary>{t("Inspectiegegevens")}</summary>
                      <DetailList
                      items={[
                        [
                          t("Template"),
                          builtinTemplateText(run, "name", run.template_name ||
                            run.template_code ||
                            run.template_id ||
                            t("Niet gekoppeld")),
                        ],
                        [t("Versie"), run.template_version || t("Niet vastgelegd")],
                        [t("Laatste opslag"), run.updated_at || run.inspected_at ? dateTime(run.updated_at || run.inspected_at) : t("Nog niet opgeslagen")],
                        [t("Inspecteur"), inspector || t("Inspecteur nog niet vastgelegd")],
                        [
                          t("Inspectierevisie"),
                          run.revision
                            ? run.revision.slice(0, 16)
                            : t("Nieuwe inspectie"),
                        ],
                      ]}
                    />
                    </details>
                  </Card>
                </div>
              </div>
            ) : (
              <Card>
                <h2>{t("Geen controlepunten beschikbaar")}</h2>
                <p>{t("Koppel het juiste inspectietemplate aan de las. Er wordt geen resultaat toegekend zolang controlepunten ontbreken.")}</p>
                {writable && (
                  <Link
                    className="btn btn-primary"
                    to={`/projecten/${projectId}/lassen/${weldId}/bewerken${listParams.size ? `?list=${encodeURIComponent(listParams.toString())}` : ""}`}
                  >{t("Template koppelen")}</Link>
                )}
              </Card>
            )}
            {writable && (
              <div className="wi-sticky-actions wi-inspection-actions">
                <span className="wi-muted">
                  {dirty
                    ? t("Niet-opgeslagen wijzigingen")
                    : run.persisted
                      ? t("Opgeslagen versie")
                      : t("Nog niet opgeslagen")}
                </span>
                <div className="wi-actions">
                  {pendingRequired.length ? <span className="wi-next-note wi-muted">{t("Nog {count} verplichte controlepunten te beoordelen.", { count: pendingRequired.length })}</span> : null}
                  <Button
                    variant="secondary"
                    disabled={
                      busy ||
                      !items.length ||
                      Boolean(conflict) ||
                      uploads.pending > 0
                    }
                    onClick={() => save(false)}
                  >
                    {saving ? t("Opslaan…") : t("Tussentijds opslaan")}
                  </Button>
                  <Button
                    disabled={
                      busy ||
                      !items.length ||
                      Boolean(conflict) ||
                      uploads.pending > 0 || pendingRequired.length > 0 || issues.length > 0
                    }
                    title={pendingRequired.length ? t("Beoordeel eerst alle verplichte controlepunten. Tussentijds opslaan blijft mogelijk.") : undefined}
                    onClick={() => save(true)}
                  >{t("Opslaan en volgende las")}</Button>
                </div>
              </div>
            )}
          </>
        ) : null}
      </ResourceState>
      <ConfirmDialog
        open={blocker.state === "blocked"}
        title={t("Niet-opgeslagen inspectie")}
        description={t("Bij verlaten gaan niet-opgeslagen wijzigingen en de lokale uploadselectie verloren. Reeds geüploade bestanden blijven bewaard. Wil je deze pagina verlaten?")}
        confirmLabel={t("Verlaten zonder opslaan")}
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
