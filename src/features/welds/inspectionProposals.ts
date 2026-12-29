import { t } from "@/i18n";
import type { EvidenceInspectionItem, EvidenceInspectionRun } from "@/api/inspectionRuntime";
import { criterionKey, inspectionItems } from "./inspectionFormModel";

const unassessed = new Set([
  "", "uninspected", "niet_gecontroleerd", "not_checked", "not_reviewed", "pending", "open", "draft", "concept",
]);
function untouched(value: unknown) {
  return unassessed.has(String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_"));
}

function blankCheck(row: Record<string, unknown>) {
  return untouched(row.status) && untouched(row.result) && !row.approved &&
    !row.checked_by && !row.checked_at && !row.comment && !row.remark &&
    !String(row.measured_value ?? "").trim() &&
    !(Array.isArray(row.evidence_attachment_ids) && row.evidence_attachment_ids.length);
}

// Suggestions are presentation state only. The server run, template, actual
// results and progress remain untouched until the inspector explicitly acts.
export function initialInspectionProposals(run: EvidenceInspectionRun) {
  const rows = inspectionItems(run);
  const keys = new Set(rows.map(criterionKey));
  const source = run as Record<string, unknown>;
  if (run.persisted !== false || run.id || run.revision || run.inspected_at ||
    run.history?.length || run.repairs?.length || run.findings?.length ||
    source.review_required || source.reinspection || source.reinspection_revision ||
    ![run.status, run.overall_result, source.overall_status, source.result].every(untouched) ||
    !rows.length || keys.size !== rows.length || !rows.every(blankCheck) ||
    // A legacy response may include original checks beside normalized sections.
    (Array.isArray(source.checks) && !source.checks.every(check => check && blankCheck(check)))) {
    return new Set<string>();
  }
  return keys;
}

export function isNewWeld(weld: Record<string, unknown> | undefined) {
  return Boolean(weld && !weld.inspection_id && !weld.inspected_at && !weld.reinspection_required &&
    [weld.status, weld.result, weld.inspection_status, weld.inspection_result].every(untouched));
}

export function missingProposalInput(item: EvidenceInspectionItem, evidenceTypes: ReadonlyMap<string, string>) {
  // A group decision cannot declare an independent inspection, release,
  // hold point or repair complete, including when a different point failed.
  const key = String(item.code || '').toLowerCase();
  if (['final_release', 'nonconformity_repair'].includes(String(item.section_code)) ||
      ['release', 'repair', 'reinspection', 'nonconformity'].includes(String(item.category)) ||
      /(^|_)(release[d]?|repair|reinspection|approved|hold_point|open_nc)(_|$)/.test(key))
    return t("Beoordeel dit punt afzonderlijk.");
  const measurement = [item.input_type, item.result_type].some(type =>
    ["measurement", "numeric", "number"].includes(String(type || "").trim().toLowerCase()));
  if (measurement && !String(item.measured_value ?? "").trim()) return t("Vul de meetwaarde in.");
  if (!item.requires_photo && !item.requires_document) return "";
  const types = (item.evidence_attachment_ids || []).map(id => evidenceTypes.get(id)?.toLowerCase());
  const needsPhoto = item.requires_photo && !types.some(type => type?.startsWith("image/"));
  const needsDocument = item.requires_document && !types.some(type => type && !type.startsWith("image/"));
  if (needsPhoto && needsDocument) return t("Koppel een foto en een document.");
  if (needsPhoto) return t("Koppel een foto.");
  if (needsDocument) return t("Koppel een document.");
  return "";
}

// Older live-template drafts omit input_type. Project snapshots are authoritative
// and must never be enriched from a newer version of the template catalogue.
export function liveTemplateSource(run: EvidenceInspectionRun | null) {
  const snapshot = (run as { template_snapshot?: Record<string, unknown> } | null)?.template_snapshot;
  if (!snapshot?.source_hash || snapshot.project_snapshot_id) return null;
  return snapshot;
}

type RuntimePoint = { code?: string; input_type?: string };
type RuntimeTemplate = {
  id?: string;
  version?: number | string;
  is_active?: boolean;
  items?: RuntimePoint[];
  items_json?: RuntimePoint[];
  sections?: { items?: RuntimePoint[] }[];
};
export type ProposalCatalogue = { success?: boolean; degraded?: boolean; templates?: RuntimeTemplate[] };

export function liveProposalTypes(run: EvidenceInspectionRun, catalogue: ProposalCatalogue) {
  const snapshot = liveTemplateSource(run);
  const types = new Map<string, string>();
  if (!snapshot || !run.template_id || !run.template_version ||
    (snapshot.template_id && snapshot.template_id !== run.template_id) ||
    (snapshot.template_version && String(snapshot.template_version) !== String(run.template_version)) ||
    !catalogue?.success || catalogue.degraded || !Array.isArray(catalogue.templates)) return types;
  const matches = catalogue.templates.filter(template =>
    template?.id === run.template_id && template.is_active !== false &&
    String(template.version) === String(run.template_version));
  if (matches.length !== 1) return types;
  const [template] = matches;
  const rows = template.items ?? template.items_json ?? template.sections?.flatMap(section => section.items || []);
  if (!Array.isArray(rows)) return types;
  for (const point of rows) {
    if (!point?.code) continue;
    // Duplicate codes cannot identify a unique rule.
    const type = String(point.input_type || "").trim().toLowerCase();
    types.set(point.code, !types.has(point.code) && ["status", "measurement", "numeric", "number"].includes(type) ? type : "");
  }
  return types;
}
