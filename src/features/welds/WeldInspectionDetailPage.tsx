import { DictationControl } from '@/components/DictationControl';
import { useOutbox, LocalInspection, useConnection } from './offline/FieldMode';
import { disconnected } from './offline/sync';
import type { InspectionInput, PendingInspection } from './offline/inspectionOutbox';
import { weldInspectionPath, weldsForWorklist } from './weldWorklistModel';
import type { Weld } from '@/types/domain';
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
import { ApiError, apiRequest } from "@/api/client";
import { getProject, getProjectWelds } from "@/api/projects";
import { getWeld, getWeldAttachments } from "@/api/welds";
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
  initialInspectionProposals, isNewWeld, liveProposalTypes, liveTemplateSource,
  missingProposalInput, type ProposalCatalogue,
} from "./inspectionProposals";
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
import { attachmentRows, WeldEvidencePanel } from "./WeldEvidencePanel";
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
  const online = useConnection();
  const outbox = useOutbox();
  const queued = outbox.entries.find(entry=>entry.projectId===projectId && entry.weldId===weldId);
  const [reviewing,setReviewing] = useState<PendingInspection | undefined>();
  const pendingRef = useRef(false);
  const queueLocked = Boolean(queued && reviewing?.stamp!==queued.stamp);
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
    refetchOnMount: "always",
  });
  const [run, setRun] = useState<EvidenceInspectionRun | null>(null);
  const [planningSave, setPlanningSave] = useState<{
    projectId: string; weldId: string; revision: string; hash: string;
  } | null>(null);
  const [items, setItems] = useState<EvidenceInspectionItem[]>([]);
  const [proposals, setProposals] = useState<Set<string>>(() => new Set());
  const repairView = params.get("view") === "repair";
  const [notes, setNotes] = useState("");
  const [selected, setSelected] = useState("");
  const observations = useRef<HTMLDetailsElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const activeRow = useRef<HTMLButtonElement>(null);
  const jumpRequested = useRef(false);
  const firstView = useRef(true);
  function openPoint(key: string) {
    if (key === selected) {
      focusPoint();
      return;
    }
    jumpRequested.current = true;
    setSelected(key);
  }
  function focusPoint() {
    const target = heading.current;
    if (!target) return;
    target.focus({ preventScroll: true });
    target.closest(".wi-point")?.scrollIntoView?.({ block: "start", behavior: "instant" });
    const row = activeRow.current;
    const list = row?.parentElement;
    if (row && list && list.scrollHeight > list.clientHeight) {
      const area = list.getBoundingClientRect();
      const bounds = row.getBoundingClientRect();
      if (bounds.top < area.top || bounds.bottom > area.bottom)
        list.scrollTop += bounds.top - area.top - (area.height - bounds.height) / 2;
    }
  }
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
      setProposals(new Set());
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
    if (run || !query.isSuccess || query.isFetching) return;
    applyRun(query.data);
    if (writable && !support && !repairView) setProposals(initialInspectionProposals(query.data));
  }, [query.data, query.isSuccess, query.isFetching, run, applyRun, writable, support, repairView]);
  useEffect(() => {
    if (!dirty && !hasPendingUploads) return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, hasPendingUploads]);
  useEffect(()=>{
    if(queued) pendingRef.current=true;
    else if(pendingRef.current && !dirty && !saving && !conflict && query.data && !query.isFetching){
      pendingRef.current=false;
      applyRun(query.data);
      setReviewing(undefined);
    }
  },[queued,dirty,saving,conflict,applyRun,query.data,query.isFetching]);

  async function reviewLocal(entry: PendingInspection) {
    if (!online || busy || !writable || support || !outbox.box) return;
    try{
      const latest=await getSafeWeldInspection(projectId,weldId);
      setRun(latest);
      setItems(entry.input.results);
      setNotes(entry.input.notes);
      uploads.restore(entry.files);
      setProposals(new Set());

      setKeepLocal([]);
      setKeepNotes(false);
      setReviewing(entry);
      setConflict(latest);
      setError("");
    }catch{setError(t("De serverversie is niet beschikbaar. De lokale kopie blijft bewaard."));}
  }
  async function discardLocal(entry:PendingInspection) {
    if(await outbox.box?.remove(entry)){
      if(query.data)applyRun(query.data);
      uploads.restore([]);
      setReviewing(undefined);
      setError("");
    }else setError(t("De lokale kopie is gewijzigd. Probeer opnieuw."));
  }
  function detachLocalProof(key:string) {
    const id=uploads.entries.find(e=>e.key===key)?.proofId;
    if(id)setItems(rows=>rows.map(r=>({...r,evidence_attachment_ids:r.evidence_attachment_ids?.filter(x=>x!==id)})));
    uploads.remove(key);
  }
  const current =
    items.find((item) => criterionKey(item) === selected) || items[0];
  const completed = items.filter((item) =>
    ["conform", "not_conform", "not_applicable"].includes(
      normalizeInspectionResult(item.result),
    ),
  ).length;
  const canPropose = writable && !support && !repairView && !conflict && run === query.data &&
    query.isSuccess && !query.isFetching && weld.isSuccess && !weld.isFetching && isNewWeld(weld.data);
  const proposed = (item: EvidenceInspectionItem) => canPropose && proposals.has(criterionKey(item)) &&
    normalizeInspectionResult(item.result) === "uninspected";
  // Observe the existing evidence panel's query. Do not fetch a second list.
  const evidence = useQuery({
    queryKey: ["weld-attachments", projectId, weldId],
    queryFn: async () => attachmentRows(await getWeldAttachments(projectId, weldId)),
    enabled: false,
  });
  const evidenceTypes = new Map((evidence.isSuccess ? evidence.data : []).map(file => [file.id, file.mime_type || ""]));
  for(const proof of uploads.localFiles) evidenceTypes.set(proof.id,proof.file.type);
  const suggestions = items.filter(proposed);
  const liveSource = liveTemplateSource(run);
  const fallback = useQuery({
    queryKey: ["inspection-proposal-types", projectId, weldId, run?.template_id, run?.template_version, liveSource?.source_hash],
    enabled: Boolean(liveSource && run?.template_id && run.template_version &&
      suggestions.some(item => !item.input_type?.trim())),
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      // The general catalogue normalizer defaults unknown types to "status".
      // For a group decision only explicit, matching metadata is sufficient.
      const catalogue = await apiRequest<ProposalCatalogue>("/norms/runtime", { signal });
      return liveProposalTypes(run!, catalogue);
    },
  });
  const missingInput = (item: EvidenceInspectionItem) => {
    if (!liveSource || item.input_type?.trim()) return missingProposalInput(item, evidenceTypes);
    if (fallback.isFetching) return t("Gegevens worden geladen…");
    const type = fallback.isSuccess && fallback.data.get(item.code);
    if (!type) return t("Controleer dit punt afzonderlijk. Het invoertype is niet bevestigd.");
    return missingProposalInput({ ...item, input_type: type }, evidenceTypes);
  };
  const ready = new Set(suggestions.filter(item => !missingInput(item)).map(criterionKey));
  const blocked = suggestions.find(item => !ready.has(criterionKey(item)));
  const issues = inspectionValidation(items);
  // Nothing is assessed until the inspector explicitly chooses the green action.
  // Show the first point that would still block that action.
  const pendingRequired = items.filter(item => item.required !== false && !ready.has(criterionKey(item)) &&
    !["conform", "not_conform", "not_applicable"].includes(normalizeInspectionResult(item.result)));
  const firstMissing = issues[0]?.key ?? (pendingRequired.length ? criterionKey(pendingRequired[0]) : "");
  const missingIndex = firstMissing ? items.findIndex(item => criterionKey(item) === firstMissing) : -1;
  useEffect(() => {
    if (repairView || !selected || !heading.current) return undefined;
    if (!jumpRequested.current && !firstView.current) return undefined;
    const frame = requestAnimationFrame(() => {
      // A late first paint must not take focus from an inspector already entering a measurement.
      const editing = document.activeElement?.matches('input, textarea, select, [contenteditable="true"]');
      if (jumpRequested.current || (firstView.current && !editing && !window.location.hash && writable)) {
        focusPoint();
      }
      jumpRequested.current = false;
      firstView.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [selected, repairView, writable]);

  const requiresDetails = current && (
    ["not_conform", "not_applicable", "in_control"].includes(normalizeInspectionResult(current.result)) ||
    Boolean((proposed(current) && missingInput(current)) ||
      current.requires_photo || current.requires_document || current.comment || current.measured_value ||
      current.evidence_attachment_ids?.length || uploads.entries.length)
  );
  useEffect(() => {
    if (observations.current && requiresDetails) observations.current.open = true;
  }, [selected, requiresDetails]);

  function patch(changes: Partial<EvidenceInspectionItem>) {
    if (!writable || !current || busy || conflict) return;
    if (changes.result !== undefined) {
      // An explicit "Niet gecontroleerd" is also a decision. A later group
      // confirmation must never overwrite that choice.
      const key = criterionKey(current);
      setProposals(keys => new Set([...keys].filter(value => value !== key)));
    }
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
  async function save(advance = false, acceptGreen = false) {
    if (!writable || !run || lock.current || conflict || uploads.busy || uploads.pending) return;
    if (acceptGreen && (!advance || !canPropose || !ready.size)) return;
    // Use one immutable snapshot for validation and the single write. Drafts never
    // adopt proposals. A failed write leaves every original decision untouched.
    const saveRows: EvidenceInspectionItem[] = acceptGreen
      ? items.map(item => ready.has(criterionKey(item)) && proposed(item)
        ? { ...item, result: "conform" }
        : item)
      : items;
    const unassessed = advance && saveRows.find(item => item.required !== false &&
      !["conform", "not_conform", "not_applicable"].includes(normalizeInspectionResult(item.result)));
    if (unassessed) {
      openPoint(criterionKey(unassessed));
      setError(t("Beoordeel eerst alle verplichte controlepunten. Tussentijds opslaan blijft mogelijk."));
      return;
    }
    const issue = inspectionValidation(saveRows)[0];
    if (issue) {
      openPoint(issue.key);
      setError(issue.message);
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
      const input: InspectionInput = {
        expected_revision: run.revision,
        results: saveRows,
        remarks: notes,
        notes,
        template_id: run.template_id,
      };
      async function keepOnDevice(){
        if(!outbox.box || !run || support || repairView) {
          setError(t("Geen lokale opslag beschikbaar. Je invoer blijft open."));
          return;
        }
        try {
          const label=String(weld.data?.weld_no || weld.data?.weld_number || weldId);
          await outbox.box.stage(projectId,weldId,label,run,input,uploads.localFiles,reviewing);
        } catch (reason) {
          setError(reason instanceof DOMException && reason.name === "NotReadableError"
            ? t("Dit apparaat kan de bijlage nu niet lezen. Laat de inspectie open en sla opnieuw op zodra je verbinding hebt.")
            : t("Opslaan op dit apparaat mislukt. Houd de inspectie open en controleer je opslagruimte en verbinding."));
          return;
        }
        setReviewing(undefined);
        setPlanningSave(null);
        setProposals(new Set());

        dirtyRef.current=false;
        setDirty(false);
        uploads.restore([]);
        if(advance && !navigator.onLine){
          const list=cache.getQueryData<{items:Weld[]}>(['project-welds',projectId]);
          const next=weldsForWorklist(list?.items||[],listParams).find(w=>{
            const id=String(w.id);
            return id!==weldId && !outbox.entries.some(e=>e.projectId===projectId&&e.weldId===id)
              && cache.getQueryData(['weld',projectId,id])
              && cache.getQueryData<EvidenceInspectionRun>(['inspection',projectId,id])?.persisted===false;
          });
          if(next)navigate(weldInspectionPath(projectId,String(next.id),listParams));
        }
      }
      if (!navigator.onLine || uploads.localFiles.length || reviewing) {
        await keepOnDevice();
        return;
      }
      let saved: EvidenceInspectionRun;
      try{saved=await saveSafeWeldInspection(projectId,weldId,input);}
      catch(error){
        if(!disconnected(error))throw error;
        await keepOnDevice();
        return;
      }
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
        setProposals(new Set());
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
    if(reviewing && !keepLocal.length && !keepNotes) {
      // Discarding a persistent copy, including local files, always requires explicit confirmation.
      setConflict(null);
      setReviewing(undefined);
      setError("");
      return;
    }
    const merged = mergeReviewedInspection(conflict, items, keepLocal);
    const nextNotes = keepNotes ? notes : conflict.notes || "";
    if(reviewing){
      const ids=new Set(merged.flatMap(r=>r.evidence_attachment_ids || []));
      uploads.restore(reviewing.files.filter(f=>ids.has(f.id)));
    }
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
      {queueLocked && queued ? <>
        <LocalInspection entry={queued} onCompare={()=>void reviewLocal(queued)} onRemove={()=>void discardLocal(queued)}/>
        {error && <p role="alert">{error}</p>}
        <Link className="btn btn-secondary" to={returnPath}>{t("Terug naar werklijst")}</Link>
      </> : !online && !run && !query.data ? <div className="wi-local-card"><p>{t("Deze las is niet offline voorbereid. Ga terug naar de werklijst of verbind met internet.")}</p>
        <Link to={returnPath}>{t("Terug naar werklijst")}</Link></div> : <ResourceState
        loading={!run && (query.isPending || query.isFetching)}
        error={!run ? query.error : undefined}
        onRetry={() => query.refetch()}
      >
        {run ? (
          <>
            {!support && writable && canReturn && <PlanningReturn projectId={projectId} weldId={weldId}
              disabled={dirty || busy || hasPendingUploads || Boolean(conflict)}
              saved={planningSave} canRequest={writable && !busy && !conflict} />}
            {!online && <div className="wi-field-status">{t("Offline · opslaan bewaart deze inspectie lokaal tot synchronisatie.")}</div>}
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
                onInspect={(keys) => {
                  const firstReopened = items.find(item => keys.includes(criterionKey(item)));
                  if (firstReopened) {
                    jumpRequested.current = true;
                    setSelected(criterionKey(firstReopened));
                  }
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
                      className={proposed(current) ? "wi-proposed-result" : undefined}
                      value={criterionKey(current)}
                      onChange={(e) => openPoint(e.target.value)}
                    >
                      {items.map((item, index) => (
                        <option
                          key={criterionKey(item)}
                          value={criterionKey(item)}
                          className={proposed(item) ? "wi-proposed-result" : undefined}
                        >
                          {index + 1}. {proposed(item) && t("Conform (voorstel)")}{proposed(item) && " · "}
                          {builtinItemText(run.template_presentation, item, "label", item.label)}
                          {!proposed(item) && " · "}{proposed(item) ? null : normalizeInspectionResult(item.result) ===
                          "uninspected"
                            ? t("Nog beoordelen")
                            : normalizeInspectionResult(item.result) ===
                                "conform"
                              ? t("Conform")
                              : normalizeInspectionResult(item.result) ===
                                  "not_conform"
                                ? t("Niet conform")
                                : normalizeInspectionResult(item.result) === "not_applicable" ? t("N.v.t.") : t("In controle")}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="wi-desktop-criteria">
                    <h2>{t("Controlepunten")}</h2>
                    <div
                      className="wi-progress" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={completed}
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
                          ref={criterionKey(current) === criterionKey(item) ? activeRow : undefined}
                          onClick={() => openPoint(criterionKey(item))}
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
                          {proposed(item)
                            ? <Badge className="wi-proposed-result">{t("Conform (voorstel)")}</Badge>
                            : <InspectionStatus value={item.result} />}
                        </button>
                      ))}
                    </div>
                  </div>
                </Card>
                <div className="wi-stack">
                  <Card>
                    <div className="wi-point">
                      <div className="wi-point-info">
                        <strong>{String(weld.data?.weld_no || weld.data?.weld_number || "")}</strong>
                        <span>{t("Controlepunt {current} van {total}", { current: items.indexOf(current) + 1, total: items.length })}</span>
                      </div>
                      <h2 ref={heading} tabIndex={-1}>{builtinItemText(run.template_presentation, current, "label", current.label)}</h2>
                    </div>
                    {(current.norm_reference || current.norm_code) && <p className="wi-muted">
                      {current.norm_reference || current.norm_code}
                    </p>}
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
                              className={value === "conform" && proposed(current) ? "wi-proposed-result" : undefined}
                              aria-label={title}
                              aria-describedby={value === "conform" && proposed(current) ? "wi-proposal-help" : undefined}
                              variant={
                                !proposed(current) && value === normalizeInspectionResult(current.result)
                                  ? "primary"
                                  : "secondary"
                              }
                              disabled={busy || hasPendingUploads || Boolean(conflict)}
                              aria-pressed={
                                value === normalizeInspectionResult(current.result)
                              }
                              onClick={() => patch({ result: value })}
                            >
                              {value === "conform" && proposed(current) ? t("Conform (voorstel)") : title}
                            </Button>
                          ))}
                        </div>
                      </>
                    ) : null}
                    <div className="wi-point-nav">
                      <Button variant="secondary" disabled={items.indexOf(current) === 0}
                        onClick={() => openPoint(criterionKey(items[items.indexOf(current) - 1]))}>
                        {t("Vorige controle")}
                      </Button>
                      <Button variant="secondary" disabled={items.indexOf(current) === items.length - 1}
                        onClick={() => openPoint(criterionKey(items[items.indexOf(current) + 1]))}>
                        {t("Volgende controle")}
                      </Button>
                    </div>
                    {suggestions.length > 0 && (
                      <div className="wi-proposal-panel">
                        <p id="wi-proposal-help">{t("Controleer alle punten en geef afwijkingen aan. Je bevestigt de groene voorstellen als conform, slaat de inspectie op en gaat verder.")}</p>
                        {blocked && (
                          <button
                            type="button" className="wi-proposal-missing"
                            disabled={busy || hasPendingUploads}
                            onClick={() => openPoint(criterionKey(blocked))}
                          >
                            {missingInput(blocked)}{" "}
                            <strong>{t("Naar punt {number}", { number: items.indexOf(blocked) + 1 })}</strong>
                          </button>
                        )}
                      </div>
                    )}
                    <details className="wi-observations" key={selected} ref={observations}
                      open={!writable || window.innerWidth > 900}>
                      <summary>{t("Meting, toelichting en bewijs")}</summary>
                      {writable ? (
                        <>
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
                            <DictationControl
                              key={criterionKey(current)}
                              field={t("Toelichting / afwijking")}
                              disabled={busy || Boolean(conflict)}
                              value={current.comment || ""}
                              onChange={comment => patch({ comment })}
                            />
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
                          onRemove={detachLocalProof}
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
                    </details>
                  </Card>
                  <Card>
                    {writable ? (
                      <>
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
                      <DictationControl
                        field={t("Algemene opmerkingen")}
                        disabled={busy || Boolean(conflict)}
                        value={notes}
                        onChange={value => {
                          setNotes(value);
                          dirtyRef.current = true;
                          setDirty(true);
                        }}
                      />
                      </>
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
                <span className="wi-muted" role="status">
                  {saving ? t("Opslaan…") : dirty
                    ? t("Niet-opgeslagen wijzigingen")
                    : run.persisted
                      ? t("Opgeslagen versie")
                      : suggestions.length
                        ? t("Groene voorstellen zijn nog niet beoordeeld.")
                        : t("Nog niet opgeslagen")}
                </span>
                <div className="wi-actions">
                  {!repairView && missingIndex >= 0 && (
                    <button className="wi-next-note" type="button" disabled={busy || Boolean(conflict)}
                      title={issues[0]?.message || t("Beoordeel eerst alle verplichte controlepunten. Tussentijds opslaan blijft mogelijk.")}
                      onClick={() => openPoint(firstMissing)}>
                      {issues[0]?.message || t("Nog {count} te beoordelen", { count: pendingRequired.length })}
                      {" · "}<strong>{t("Naar punt {number}", { number: missingIndex + 1 })}</strong>
                    </button>
                  )}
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
                    key={ready.size ? "confirm-green" : "save"}
                    className={ready.size ? "wi-confirm-proposals" : undefined}
                    aria-describedby={ready.size ? "wi-proposal-help" : undefined}
                    disabled={
                      busy ||
                      !items.length ||
                      Boolean(conflict) ||
                      uploads.pending > 0 || pendingRequired.length > 0 || issues.length > 0
                    }
                    title={pendingRequired.length ? t("Beoordeel eerst alle verplichte controlepunten. Tussentijds opslaan blijft mogelijk.") : undefined}
                    onClick={() => save(true, ready.size > 0)}
                  >{ready.size
                    ? t("Groen bevestigen en opslaan ({count})", { count: ready.size })
                    : t("Opslaan en volgende las")}</Button>
                </div>
              </div>
            )}
          </>
        ) : null}
      </ResourceState>}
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
