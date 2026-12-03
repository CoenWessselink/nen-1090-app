import { t } from '@/i18n';
export type InspectionResult =
  "uninspected" | "in_control" | "conform" | "not_conform" | "not_applicable";

export type InspectionEvidenceItem = {
  result?: unknown;
  status?: unknown;
  allow_na?: boolean;
  required?: boolean;
};

/** Only an explicit result is evidence. Template defaults are never results. */
export function normalizeInspectionResult(value: unknown): InspectionResult {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (
    [
      "not_conform",
      "non_conform",
      "non_compliant",
      "not_compliant",
      "defect",
      "rejected",
      "repair_required",
      "niet_conform",
      "afgekeurd",
    ].includes(raw)
  )
    return "not_conform";
  if (["conform", "compliant", "ok", "approved", "goedgekeurd"].includes(raw))
    return "conform";
  if (
    ["not_applicable", "na", "n_a", "n.v.t.", "niet_van_toepassing"].includes(
      raw,
    )
  )
    return "not_applicable";
  if (
    [
      "in_control",
      "in_controle",
      "in_progress",
      "gerepareerd",
      "repaired",
    ].includes(raw)
  )
    return "in_control";
  return "uninspected";
}

export function inspectionResultForApi(value: unknown): string {
  const result = normalizeInspectionResult(value);
  return result === "uninspected" ? "niet_gecontroleerd" : result;
}

export function inspectionOverall(
  items: InspectionEvidenceItem[],
): InspectionResult {
  if (!items.length) return "uninspected";
  const outcomes = items.map((item) => {
    const result = normalizeInspectionResult(item.result ?? item.status);
    return result === "not_applicable" && item.allow_na !== true
      ? "uninspected"
      : result;
  });
  if (outcomes.includes("not_conform")) return "not_conform";
  if (outcomes.includes("uninspected")) return "uninspected";
  if (outcomes.includes("in_control")) return "in_control";
  return "conform";
}

export function inspectionResultLabel(value: unknown): string {
  const result = normalizeInspectionResult(value);
  if (result === "conform") return t("Conform");
  if (result === "not_conform") return t("Niet conform");
  if (result === "not_applicable") return t("N.v.t.");
  if (result === "in_control") return t("In controle / herinspectie");
  return t("Niet gecontroleerd");
}
