import type { CeAggregateResponse } from "@/api/ceAggregateApi";
import type { DossierReview } from "@/api/workflow";
import { inspectionOutcomeForWeld, sourceHash } from "./reportEvidence";

/** Display counts come from persisted, current inspections, never weld defaults. */
export function reportInspectionSummary(aggregate?: CeAggregateResponse) {
  if (!aggregate) return null;
  const byWeldId = new Map<string, Record<string, unknown>[]>();
  const byWeldNumber = new Map<string, Record<string, unknown>[]>();
  for (const inspection of aggregate.inspections) {
    const id = String(inspection.weld_id ?? inspection.weldId ?? "").trim();
    const number = String(inspection.weld_number ?? inspection.weld_no ?? "").trim();
    const map = id ? byWeldId : byWeldNumber;
    const key = id || number;
    if (!key) continue;
    const matches = map.get(key) || [];
    matches.push(inspection);
    map.set(key, matches);
  }
  const rows = aggregate.welds.map((weld) => ({
    weld,
    result: inspectionOutcomeForWeld(weld, [
      ...(byWeldId.get(String(weld.id ?? "").trim()) || []),
      ...(byWeldNumber.get(String(weld.weld_number ?? weld.weld_no ?? weld.code ?? "").trim()) || []),
    ]),
  }));
  const conform = rows.filter((row) => row.result === "conform").length;
  const notApplicable = rows.filter((row) => row.result === "not_applicable").length;
  const failed = rows.filter((row) => row.result === "not_conform").length;
  const unfinished = rows.filter(
    (row) => row.result === "uninspected" || row.result === "in_control",
  ).length;
  return {
    total: rows.length,
    conform,
    notApplicable,
    failed,
    unfinished,
    open: failed + unfinished,
    firstOpenWeld: rows.find(
      (row) => row.result !== "conform" && row.result !== "not_applicable",
    )?.weld,
  };
}

/** A summary and a review loaded separately must still describe the same source. */
export function reportSourceMatches(
  review: DossierReview | null | undefined,
  aggregate: CeAggregateResponse | null | undefined,
): boolean {
  if (!review || !aggregate) return false;
  const snapshot = aggregate as unknown as Record<string, unknown>;
  return Boolean(
    review.project_id &&
    String(aggregate.project.id || "") === review.project_id &&
    review.revision &&
    snapshot.revision === review.revision &&
    /^[a-f0-9]{64}$/i.test(review.source_hash) &&
    sourceHash(snapshot) === review.source_hash,
  );
}

/** Review/release changes matter to the PDF even when source geometry is unchanged. */
export function reportSnapshotKey(review: DossierReview): string {
  return JSON.stringify([
    review.project_id,
    review.revision,
    review.source_hash,
    review.status,
    review.latest_review?.id || null,
    review.release?.id || null,
  ]);
}
