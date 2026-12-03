import { t } from '@/i18n';
import type { DossierReview } from "@/api/workflow";
import { isCurrentDossierRelease } from "./dossierReviewModel";
import {
  inspectionOverall,
  normalizeInspectionResult,
  type InspectionResult,
} from "@/features/welds/inspectionEvidence";

type RecordData = Record<string, unknown>;
export type EvidenceLabel = {
  label: string;
  tone: "green" | "red" | "blue";
  verified: boolean;
};

function record(value: unknown): RecordData {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordData)
    : {};
}

function records(value: unknown): RecordData[] {
  return Array.isArray(value) ? value.map(record) : [];
}

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function hash(value: unknown): string {
  const candidate = text(value).replace(/^sha256:/i, "");
  return /^[a-f0-9]{64}$/i.test(candidate) ? candidate.toLowerCase() : "";
}

export function sourceHash(aggregate: RecordData): string {
  const audit = record(aggregate.audit);
  return hash(aggregate.source_hash ?? audit.source_hash);
}

export function documentEvidence(
  row: RecordData,
  at = new Date(),
): EvidenceLabel {
  const expiry = text(row.valid_until ?? row.expiry_date ?? row.expires_at);
  if (expiry) {
    const expires = Date.parse(
      expiry.length === 10 ? `${expiry}T23:59:59.999Z` : expiry,
    );
    if (!Number.isFinite(expires))
      return { label: t("Geldigheid onbekend"), tone: "blue", verified: false };
    if (expires < at.getTime())
      return { label: t("Verlopen"), tone: "red", verified: false };
  }
  const status = text(
    row.approval_status ?? row.validation_status ?? row.status,
  ).toLowerCase();
  if (
    [
      "revoked",
      "invalid",
      "rejected",
      "expired",
      "not_conform",
      "non_conform",
    ].includes(status)
  )
    return {
      label: status === "expired" ? t("Verlopen") : t("Niet goedgekeurd"),
      tone: "red",
      verified: false,
    };
  // Merely being present or having a future date is not an approval.
  if (["approved", "valid", "verified", "conform"].includes(status))
    return { label: t("Goedgekeurd"), tone: "green", verified: true };
  return {
    label: t("Beoordeling niet vastgelegd"),
    tone: "blue",
    verified: false,
  };
}

export function inspectionControls(inspection: RecordData): RecordData[] {
  const checks = records(inspection.checks);
  if (checks.length) return checks;
  const results = records(inspection.results);
  if (results.length) return results;
  const sections = records(inspection.sections).flatMap((section) =>
    records(section.items),
  );
  return sections.length ? sections : records(inspection.items);
}

export function currentInspectionForWeld(
  weld: RecordData,
  inspections: RecordData[],
): RecordData | null {
  const id = text(weld.id);
  const number = text(weld.weld_number ?? weld.weld_no ?? weld.code);
  const candidates = inspections.filter((inspection) => {
    const linkedId = text(inspection.weld_id ?? inspection.weldId);
    if (linkedId) return Boolean(id) && linkedId === id;
    const linkedNumber = text(inspection.weld_number ?? inspection.weld_no);
    return Boolean(number) && linkedNumber === number;
  });
  const markedCurrent = candidates.filter(
    (inspection) => inspection.is_current === true,
  );
  const selected = markedCurrent.length === 1 ? markedCurrent : candidates;
  // Multiple runs require an explicit current revision; never mix past results.
  if (selected.length !== 1 || selected[0].persisted === false) return null;
  return selected[0];
}

export function inspectionOutcomeForWeld(
  weld: RecordData,
  inspections: RecordData[],
): InspectionResult {
  const inspection = currentInspectionForWeld(weld, inspections);
  if (!inspection) return "uninspected";
  if (
    normalizeInspectionResult(
      inspection.overall_status ?? inspection.result ?? inspection.status,
    ) === "not_conform"
  )
    return "not_conform";
  return inspectionOverall(
    inspectionControls(inspection).map((item) => ({
      ...item,
      result: item.result ?? item.status,
      allow_na: item.allow_na === true,
    })),
  );
}

export function reportEvidence(aggregate: RecordData) {
  const welds = records(aggregate.welds);
  const inspections = records(aggregate.inspections);
  const outcomes = welds.map((weld) =>
    inspectionOutcomeForWeld(weld, inspections),
  );
  const inspected = outcomes.filter(
    (outcome) => outcome === "conform" || outcome === "not_conform",
  ).length;
  const nonconform = outcomes.filter(
    (outcome) => outcome === "not_conform",
  ).length;
  const currentHash = sourceHash(aggregate);
  const projectId = text(record(aggregate.project).id);
  const review = record(aggregate.review_state);
  const rawRelease = record(review.release);
  const latestReview = record(review.latest_review);
  const release: RecordData = {
    ...rawRelease,
    reviewed_by: latestReview.actor_name || latestReview.actor_id,
    reviewed_at: latestReview.created_at,
    released_by: rawRelease.actor_name || rawRelease.actor_id,
  };
  const reviewVerified = Boolean(
    latestReview.id &&
    latestReview.decision === "approved" &&
    latestReview.actor_id &&
    latestReview.revision === review.revision &&
    text(review.source_hash) === currentHash &&
    text(review.project_id) === projectId &&
    Number.isFinite(Date.parse(text(latestReview.created_at))),
  );
  const releaseVerified = Boolean(
    Array.isArray(review.blockers) &&
    Array.isArray(review.requirements) &&
    isCurrentDossierRelease(review as unknown as DossierReview) &&
    text(review.project_id) === projectId &&
    text(review.source_hash) === currentHash,
  );
  const label = releaseVerified
    ? t("Vrijgegeven")
    : nonconform
      ? t("Niet conform · niet vrijgegeven")
      : t("Concept · niet vrijgegeven");
  const tone = releaseVerified ? "green" : nonconform ? "red" : "blue";
  return {
    label,
    tone,
    released: releaseVerified,
    reviewed: reviewVerified,
    release,
    sourceHash: currentHash,
    inspected,
    nonconform,
    total: welds.length,
  };
}
