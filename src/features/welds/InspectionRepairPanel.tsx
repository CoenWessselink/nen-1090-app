import { invalidateProjectWorkflow } from "@/features/mobile/workflowCache";
import { useAccess } from "@/hooks/useAccess";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { EvidenceInspectionRun } from "@/api/inspectionRuntime";
import {
  getInspectionHistory,
  registerRepair,
  startReinspection,
  type RepairRecord,
} from "@/api/workflow";
import { uploadWeldPhoto } from "@/api/welds";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { dateTime, Message, ResourceState } from "@/features/mobile/WorkflowUI";
import { UploadQueuePanel } from "@/features/mobile/UploadQueuePanel";
import { useUploadQueue } from "@/features/mobile/uploadQueue";
import { WeldEvidencePanel } from "./WeldEvidencePanel";
import { inspectionItems, criterionKey } from "./inspectionFormModel";
import { normalizeInspectionResult } from "./inspectionEvidence";
import { inspectionControls } from "@/features/ce-dossier/reportEvidence";
import { InspectionStatus } from "@/features/mobile/WorkflowUI";
export function InspectionRepairPanel({
  projectId,
  weldId,
  run,
  onUpdated,
  dirty,
  onInspect,
}: {
  projectId: string;
  weldId: string;
  run: EvidenceInspectionRun;
  onUpdated: (run: EvidenceInspectionRun) => void;
  dirty: boolean;
  onInspect?: () => void;
}) {
  const writable = useAccess("welds.write");
  const history = useQuery({
    queryKey: ["inspection-history", projectId, weldId],
    queryFn: () => getInspectionHistory(projectId, weldId),
  });
  const cache = useQueryClient();
  const uploads = useUploadQueue();
  const lock = useRef(false);
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [repair, setRepair] = useState<RepairRecord | null>(null);
  const [message, setMessage] = useState("");
  const failed = inspectionItems(run).filter(
    (item) => normalizeInspectionResult(item.result) === "not_conform",
  );
  const repairs = (run.repairs || []) as RepairRecord[];
  const currentRepair =
    repair || repairs.find((item) => item.status === "recorded");
  async function upload() {
    if (!writable) return;
    setBusy(true);
    try {
      await uploads.run((file) => uploadWeldPhoto(projectId, weldId, file));
      await cache.invalidateQueries({
        queryKey: ["weld-attachments", projectId, weldId],
      });
    } finally {
      setBusy(false);
    }
  }
  async function action(kind: "repair" | "reinspect") {
    if (!writable || lock.current || !run.revision || dirty) return;
    if (
      kind === "repair" &&
      (description.trim().length < 3 || !evidence.length)
    ) {
      setError(
        "Beschrijf het uitgevoerde herstel en selecteer minimaal één opgeslagen bewijsbestand.",
      );
      return;
    }
    if (kind === "reinspect" && (!currentRepair || !reason.trim())) {
      setError(
        "Kies een opgeslagen herstel en geef de reden voor herinspectie.",
      );
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response =
        kind === "repair"
          ? await registerRepair(projectId, weldId, {
              expected_revision: run.revision,
              description: description.trim(),
              evidence_attachment_ids: evidence,
              criterion_keys: failed.map(criterionKey),
            })
          : await startReinspection(projectId, weldId, {
              expected_revision: run.revision,
              repair_id: currentRepair!.id,
              reason: reason.trim(),
            });
      setRepair(response.repair);
      onUpdated(response.inspection);
      await history.refetch();
      await invalidateProjectWorkflow(cache, projectId);
      setMessage(
        kind === "repair"
          ? "Herstel vastgelegd. De eerdere afkeur blijft zichtbaar in de historie."
          : "Herinspectie gestart. Beoordeel de betreffende controlepunten opnieuw.",
      );
      if (kind === "reinspect") onInspect?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "De actie is niet opgeslagen.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="wi-stack">
      {error ? <Message tone="error">{error}</Message> : null}
      {message ? <Message tone="success">{message}</Message> : null}
      {dirty ? (
        <Message tone="warning">
          Sla je inspectiebewerkingen eerst op voordat je herstel of
          herinspectie vastlegt.
        </Message>
      ) : null}
      <div className="wi-split">
        <Card>
          <h2>Afwijking en herstel</h2>
          {failed.length ? (
            <ul>
              {failed.map((item) => (
                <li key={criterionKey(item)}>
                  <strong>{item.label}</strong>
                  {item.comment ? ` — ${item.comment}` : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p className="wi-muted">
              Er zijn geen actuele afgekeurde controlepunten.
            </p>
          )}
          <label className="wi-field">
            Uitgevoerd herstel
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Beschrijf wat is hersteld en welke controlepunten dit betreft."
            />
          </label>
          <h3>Herstelbewijs</h3>
          <p className="wi-muted">
            Voeg het herstelbewijs toe en selecteer minimaal één opgeslagen
            bestand voor deze registratie.
          </p>
          <UploadQueuePanel
            entries={uploads.entries}
            onAdd={uploads.add}
            onRemove={uploads.remove}
            busy={busy || !writable}
            accept="image/*"
            camera
          />
          {uploads.pending ? (
            <Button
              variant="secondary"
              disabled={busy || !writable}
              onClick={upload}
            >
              Bewijs uploaden
            </Button>
          ) : null}
          <WeldEvidencePanel
            projectId={projectId}
            weldId={weldId}
            selected={evidence}
            onSelect={writable ? setEvidence : undefined}
          />
          <Button
            disabled={
              !writable ||
              busy ||
              dirty ||
              !run.revision ||
              !failed.length ||
              description.trim().length < 3 ||
              !evidence.length ||
              uploads.pending > 0
            }
            onClick={() => action("repair")}
          >
            {busy ? "Opslaan…" : "Herstel vastleggen"}
          </Button>
        </Card>
        <Card>
          <h2>Herinspectie</h2>
          <p className="wi-muted">
            Een herstelregistratie is geen goedkeuring. De inspecteur beoordeelt
            het herstel opnieuw.
          </p>
          {repairs.length ? (
            <label className="wi-field">
              Opgeslagen herstel
              <select
                value={currentRepair?.id || ""}
                onChange={(e) =>
                  setRepair(
                    repairs.find((item) => item.id === e.target.value) || null,
                  )
                }
              >
                <option value="">Kies herstel</option>
                {repairs.map((item) => (
                  <option key={item.id} value={item.id}>
                    {dateTime(item.created_at)} · {item.description}
                  </option>
                ))}
              </select>
            </label>
          ) : currentRepair ? (
            <p>{currentRepair.description}</p>
          ) : (
            <Message>Leg eerst het herstel vast.</Message>
          )}
          <label className="wi-field">
            Reden voor herinspectie
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Button
            disabled={
              !writable ||
              busy ||
              dirty ||
              !run.revision ||
              !currentRepair ||
              currentRepair.status !== "recorded" ||
              !reason.trim()
            }
            onClick={() => action("reinspect")}
          >
            Herinspectie starten
          </Button>
        </Card>
      </div>
      <Card>
        <h2>Inspectiehistorie</h2>
        <ResourceState
          loading={history.isPending}
          error={history.error}
          onRetry={() => history.refetch()}
          empty={
            !history.data?.items?.length
              ? "Nog geen opgeslagen inspectiehistorie."
              : undefined
          }
        >
          <div className="wi-stack">
            {history.data?.items?.map((item) => (
              <details className="wi-details" key={item.id}>
                <summary>
                  {dateTime(item.created_at)} ·{" "}
                  {item.actor_name || "Onbekende gebruiker"} ·{" "}
                  {(
                    {
                      "inspection.saved": "Inspectie opgeslagen",
                      "repair.recorded": "Herstel vastgelegd",
                      "reinspection.started": "Herinspectie gestart",
                      "legacy.snapshot.captured":
                        "Eerdere inspectieversie bewaard",
                    } as Record<string, string>
                  )[item.action] || item.action}{" "}
                  <Badge>
                    {item.revision?.slice(0, 10) || "Versie onbekend"}
                  </Badge>
                </summary>
                <div className="wi-table-wrap">
                  <table className="wi-table">
                    <thead>
                      <tr>
                        <th>Controlepunt</th>
                        <th>Resultaat</th>
                        <th>Waarde</th>
                        <th>Opmerking</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inspectionControls(item.snapshot || {}).map(
                        (check, index) => (
                          <tr
                            key={String(
                              check.criterion_key || check.code || index,
                            )}
                          >
                            <td>
                              {String(
                                check.label ||
                                  check.title ||
                                  check.criterion_key ||
                                  check.code ||
                                  "Controlepunt",
                              )}
                            </td>
                            <td>
                              <InspectionStatus
                                value={check.result || check.status}
                              />
                            </td>
                            <td>
                              {String(check.measured_value ?? "—")}{" "}
                              {String(check.unit || "")}
                            </td>
                            <td>
                              {String(check.comment || check.remark || "—")}
                            </td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              </details>
            ))}
          </div>
        </ResourceState>
      </Card>
    </div>
  );
}
