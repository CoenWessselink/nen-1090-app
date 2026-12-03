import { t } from '@/i18n';
import type {
  EvidenceInspectionItem,
  EvidenceInspectionRun,
} from "@/api/inspectionRuntime";
import { normalizeInspectionResult } from "./inspectionEvidence";
export const criterionKey = (item: EvidenceInspectionItem) =>
  item.criterion_key || `${item.section_code || "inspection"}:${item.code}`;
export const inspectionItems = (run: EvidenceInspectionRun) =>
  (run.sections || []).flatMap((section) =>
    (section.items || []).map((item) => ({
      ...item,
      section_code: item.section_code || section.code,
      group: item.group || section.name,
    })),
  );
export function inspectionValidation(
  items: EvidenceInspectionItem[],
): Array<{ key: string; message: string }> {
  const issues: Array<{ key: string; message: string }> = [];
  for (const item of items) {
    const result = normalizeInspectionResult(item.result);
    if (
      result === "not_applicable" &&
      (!item.allow_na || !item.comment?.trim())
    )
      issues.push({
        key: criterionKey(item),
        message: item.allow_na
          ? t("Motiveer waarom dit controlepunt niet van toepassing is.")
          : t("N.v.t. is niet toegestaan voor dit controlepunt."),
      });
    if (
      result === "not_conform" &&
      item.requires_comment_on_fail &&
      !item.comment?.trim()
    )
      issues.push({
        key: criterionKey(item),
        message: t("Beschrijf de afwijking bij dit controlepunt."),
      });
    if (
      result === "conform" &&
      (item.requires_photo || item.requires_document) &&
      !item.evidence_attachment_ids?.length
    )
      issues.push({
        key: criterionKey(item),
        message:
          t("Koppel het vereiste bewijs voordat je dit controlepunt conform vastlegt."),
      });
  }
  return issues;
}
export function mergeReviewedInspection(
  server: EvidenceInspectionRun,
  local: EvidenceInspectionItem[],
  localKeys: string[],
) {
  const locals = new Map(local.map((item) => [criterionKey(item), item]));
  const selected = new Set(localKeys);
  return inspectionItems(server).map((item) => {
    const key = criterionKey(item);
    const edited = locals.get(key);
    // Server owns the template/rules. Only reviewed evidence fields may be kept.
    return selected.has(key) && edited
      ? {
          ...item,
          result: edited.result,
          comment: edited.comment,
          measured_value: edited.measured_value,
          evidence_attachment_ids: edited.evidence_attachment_ids,
        }
      : item;
  });
}
