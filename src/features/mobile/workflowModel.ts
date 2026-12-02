import type { WorkItem } from "@/api/workflow";
import { normalizeInspectionResult } from "@/features/welds/inspectionEvidence";
import type { Weld } from "@/types/domain";
export function workItemPath(item: WorkItem): string {
  const project = `/projecten/${encodeURIComponent(item.project_id)}`;
  if (item.weld_id)
    return `${project}/lassen/${encodeURIComponent(item.weld_id)}/inspectie${/repair|herstel|reinspect/.test(item.kind) ? "?view=repair" : ""}`;
  return /document/.test(item.kind)
    ? `${project}/documenten`
    : /dossier|report|review/.test(item.kind)
      ? `${project}/ce-v2`
      : `${project}/overzicht`;
}
export function weldOutcome(weld: Weld) {
  return normalizeInspectionResult(
    weld.inspection_status ??
      weld.overall_status ??
      weld.overall_result ??
      weld.result ??
      weld.status,
  );
}
export function weldSummary(welds: Weld[], total = welds.length) {
  const outcomes = welds.map(weldOutcome);
  const assessed = outcomes.filter((value) =>
    ["conform", "not_conform", "not_applicable"].includes(value),
  ).length;
  return {
    total,
    assessed,
    rejected: outcomes.filter((value) => value === "not_conform").length,
    uninspected: outcomes.filter((value) => value === "uninspected").length,
    complete: total === welds.length,
    allConform:
      total > 0 &&
      total === welds.length &&
      outcomes.every(
        (value) => value === "conform" || value === "not_applicable",
      ),
  };
}
export function reviewStatusLabel(value?: string) {
  return (
    (
      {
        draft: "Concept",
        in_review: "In beoordeling",
        changes_requested: "Aanvulling nodig",
        approved: "Beoordeeld",
        released: "Vrijgegeven",
      } as Record<string, string>
    )[value || ""] || "Onbekend"
  );
}
