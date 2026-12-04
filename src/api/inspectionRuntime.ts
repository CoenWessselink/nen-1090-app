import { t } from '@/i18n';
import { ApiError, apiRequest, listRequest } from "@/api/client";
import {
  getNormTemplate,
  type InspectionTemplateItem,
  type InspectionTemplateSection,
  type WeldInspectionRun,
} from "@/api/norms";
import {
  inspectionOverall,
  inspectionResultForApi,
  normalizeInspectionResult,
} from "@/features/welds/inspectionEvidence";

type RuntimeRecord = Record<string, unknown>;

export type EvidenceInspectionItem = InspectionTemplateItem & {
  criterion_key?: string;
  evidence_attachment_ids?: string[];
  unit?: string;
};
export type EvidenceInspectionSection = Omit<
  InspectionTemplateSection,
  "items"
> & { items?: EvidenceInspectionItem[] };
export type EvidenceInspectionRun = Omit<
  WeldInspectionRun,
  "sections" | "results"
> & {
  sections?: EvidenceInspectionSection[];
  results?: EvidenceInspectionItem[];
  inspector?: unknown;
  inspected_at?: string;
  updated_at?: string;
  repairs?: Array<Record<string, unknown>>;
  findings?: Array<Record<string, unknown>>;
  persisted: boolean;
  revision: string | null;
};

function asRecord(payload: unknown): RuntimeRecord {
  return payload && typeof payload === "object" && !Array.isArray(payload)
    ? (payload as RuntimeRecord)
    : {};
}

function asArray<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  const record = asRecord(payload);
  for (const key of ["items", "data", "results", "checks"]) {
    if (Array.isArray(record[key])) return record[key] as T[];
  }
  return [];
}

function flag(value: unknown, fallback = false): boolean {
  if (value === true || value === 1 || value === "true") return true;
  if (value === false || value === 0 || value === "false") return false;
  return fallback;
}

function normalizeItem(
  raw: RuntimeRecord,
  index: number,
  fromTemplate = false,
): EvidenceInspectionItem {
  const code = String(
    raw.code ||
      raw.item_code ||
      raw.template_item_code ||
      raw.criterion_key ||
      `CHECK_${index + 1}`,
  );
  const label = String(raw.label || raw.title || raw.criterion_key || code);
  const rule = asRecord(raw.acceptance_rule_json);
  return {
    ...raw,
    id: String(raw.id || code),
    criterion_key: String(
      raw.criterion_key ||
        `${raw.section_code || raw.group_key || raw.category || "inspection"}:${code}`,
    ),
    evidence_attachment_ids: fromTemplate
      ? []
      : asArray<string>(raw.evidence_attachment_ids).map(String),
    unit: String(raw.unit || ""),
    code,
    label,
    title: label,
    group: String(
      raw.group ||
        raw.section_name ||
        raw.group_key ||
        raw.category ||
        t("Inspection"),
    ),
    section_code: String(
      raw.section_code || raw.group_key || raw.category || "inspection",
    ),
    norm_reference: String(
      raw.norm_reference || raw.norm || raw.norm_code || "",
    ),
    required: flag(raw.required, true),
    allow_na: flag(raw.allow_na),
    requires_photo: flag(raw.requires_photo ?? rule.requires_photo),
    requires_document: flag(raw.requires_document ?? rule.requires_document),
    requires_comment_on_fail: flag(raw.requires_comment_on_fail),
    blocks_release: flag(raw.blocks_release ?? rule.blocks_ce_release, true),
    result: fromTemplate
      ? "uninspected"
      : normalizeInspectionResult(raw.result ?? raw.status),
    measured_value:
      fromTemplate || raw.measured_value == null
        ? ""
        : String(raw.measured_value),
    comment: fromTemplate ? "" : String(raw.comment ?? raw.remark ?? ""),
  };
}

function sectionsFromItems(
  items: EvidenceInspectionItem[],
  fallbackName = t("Inspection"),
): EvidenceInspectionSection[] {
  const grouped = new Map<string, EvidenceInspectionSection>();
  items.forEach((item) => {
    const code = String(item.section_code || item.group || fallbackName);
    if (!grouped.has(code))
      grouped.set(code, {
        id: code,
        code,
        name: String(item.group || fallbackName),
        phase: t("Inspection"),
        items: [],
      });
    grouped.get(code)!.items!.push(item);
  });
  return Array.from(grouped.values());
}

function assertIdentity(
  record: RuntimeRecord,
  projectId: string | undefined,
  weldId: string,
) {
  if (
    (record.project_id &&
      projectId &&
      String(record.project_id) !== projectId) ||
    (record.weld_id && String(record.weld_id) !== weldId)
  ) {
    throw new Error(
      t("Deze inspectie hoort bij een andere las of project. Open de geselecteerde las opnieuw."),
    );
  }
}

/** Preserve persisted evidence and revision; never merge an older browser copy. */
export function normalizeInspectionPayload(
  payload: unknown,
  projectId: string | undefined,
  weldId: string,
): EvidenceInspectionRun | null {
  if (Array.isArray(payload) && payload.length > 1)
    throw new Error(
      t("De server gaf meerdere actuele inspecties terug. Open de las opnieuw."),
    );
  const record = Array.isArray(payload)
    ? asRecord(payload[0])
    : asRecord(payload);
  if (!Object.keys(record).length) return null;
  assertIdentity(record, projectId, weldId);
  const backendSections = asArray<RuntimeRecord>(record.sections);
  const checks = asArray<RuntimeRecord>(
    record.checks ?? record.results ?? record.items,
  );
  const sectionsWithItems = backendSections.filter(
    (section) => asArray(section.items).length > 0,
  );
  const sections = sectionsWithItems.length
    ? sectionsWithItems.map((section) => ({
        ...section,
        code: String(section.code || section.id || "inspection"),
        name: String(section.name || section.code || t("Inspection")),
        items: asArray<RuntimeRecord>(section.items).map((item, index) => {
          const code = String(
            item.code ||
              item.item_code ||
              item.template_item_code ||
              item.criterion_key ||
              "",
          );
          const candidates = checks.filter(
            (check) =>
              String(
                check.code ||
                  check.item_code ||
                  check.template_item_code ||
                  check.criterion_key ||
                  "",
              ) === code,
          );
          const saved =
            candidates.find(
              (check) =>
                String(check.section_code || check.group_key || "") ===
                String(section.code || ""),
            ) || (candidates.length === 1 ? candidates[0] : undefined);
          return normalizeItem(
            {
              ...item,
              ...saved,
              section_code: section.code,
              group: section.name,
            },
            index,
            record.persisted === false,
          );
        }),
      }))
    : sectionsFromItems(
        checks.map((item, index) =>
          normalizeItem(item, index, record.persisted === false),
        ),
        String(record.template_name || t("Inspection")),
      );
  const results = sections.flatMap((section) => section.items || []);
  return {
    ...record,
    id: record.id ? String(record.id) : undefined,
    project_id: String(record.project_id || projectId || ""),
    weld_id: String(record.weld_id || weldId),
    template_id: String(
      record.template_id || record.inspection_template_id || "",
    ),
    template_name: String(
      record.template_name || record.norm_template || record.norm_name || "",
    ),
    template_code: String(record.template_code || ""),
    template_version:
      typeof record.template_version === "string" ||
      typeof record.template_version === "number"
        ? record.template_version
        : undefined,
    norm_name: String(
      record.norm_name || record.template_name || record.norm_template || "",
    ),
    status: normalizeInspectionResult(record.status ?? record.overall_status),
    overall_result: inspectionOverall(results),
    notes: String(record.notes ?? record.remarks ?? ""),
    sections,
    results,
    history: asArray<RuntimeRecord>(record.history),
    attachments: asArray<RuntimeRecord>(record.attachments),
    persisted: flag(
      record.persisted,
      Boolean(record.id && !String(record.id).startsWith("draft-")),
    ),
    revision: typeof record.revision === "string" ? record.revision : null,
  };
}

function emptyRun(
  projectId: string | undefined,
  weldId: string,
): EvidenceInspectionRun {
  return {
    project_id: projectId,
    weld_id: weldId,
    status: "uninspected",
    overall_result: "uninspected",
    notes: "",
    sections: [],
    results: [],
    history: [],
    attachments: [],
    persisted: false,
    revision: null,
  };
}

async function exactTemplateDraft(
  projectId: string | undefined,
  weldId: string,
): Promise<EvidenceInspectionRun> {
  if (!projectId) return emptyRun(projectId, weldId);
  const [weld, project] = await Promise.all([
    apiRequest<RuntimeRecord>(`/projects/${projectId}/welds/${weldId}`),
    apiRequest<RuntimeRecord>(`/projects/${projectId}`),
  ]);
  const templateId = String(
    weld.runtime_template_id ||
      weld.template_id ||
      weld.inspection_template_id ||
      weld.default_template_id ||
      project.template_id ||
      project.inspection_template_id ||
      project.default_template_id ||
      "",
  ).trim();
  if (!templateId) return emptyRun(projectId, weldId);
  let template: RuntimeRecord | null = null;
  try {
    template = asRecord(await getNormTemplate(templateId));
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
    // Older tenants keep the explicitly linked template in settings. Match its
    // identity exactly; never substitute by EXC or by the first available row.
    const settings = asArray<RuntimeRecord>(
      await listRequest("/settings/inspection-templates"),
    );
    template =
      settings.find(
        (row) =>
          String(row.id) === templateId || String(row.code) === templateId,
      ) || null;
  }
  if (!template || !Object.keys(template).length)
    throw new Error(
      t("Het gekoppelde inspectietemplate is niet beschikbaar. Herstel de koppeling voordat je de inspectie vastlegt."),
    );
  const templateSections = asArray<RuntimeRecord>(template.sections);
  const rawItems = templateSections.length
    ? templateSections.flatMap((section) =>
        asArray<RuntimeRecord>(section.items).map((item) => ({
          ...item,
          group: section.name,
          section_code: section.code,
        })),
      )
    : asArray<RuntimeRecord>(template.items_json ?? template.items);
  const results = rawItems.map((item, index) =>
    normalizeItem(item, index, true),
  );
  return {
    ...emptyRun(projectId, weldId),
    template_id: String(template.id || templateId),
    template_presentation: template.template_presentation,
    template_name: String(template.name || template.code || ""),
    template_code: String(template.code || ""),
    template_version:
      typeof template.version === "string" ||
      typeof template.version === "number"
        ? template.version
        : undefined,
    norm_name: String(template.name || template.code || ""),
    sections: sectionsFromItems(results, String(template.name || t("Inspection"))),
    results,
  };
}

export async function getSafeWeldInspection(
  projectIdOrWeldId: string,
  maybeWeldId?: string,
  options: { allowTemplateLookup?: boolean } = {},
): Promise<EvidenceInspectionRun> {
  const projectId = maybeWeldId ? projectIdOrWeldId : undefined;
  const weldId = maybeWeldId || projectIdOrWeldId;
  const path = projectId
    ? `/projects/${projectId}/welds/${weldId}/inspection`
    : `/welds/${weldId}/inspection`;
  let payload: unknown;
  try {
    payload = await apiRequest<unknown>(path);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
    return options.allowTemplateLookup === false
      ? emptyRun(projectId, weldId)
      : exactTemplateDraft(projectId, weldId);
  }
  const run = normalizeInspectionPayload(payload, projectId, weldId);
  if (run) return run;
  return options.allowTemplateLookup === false
    ? emptyRun(projectId, weldId)
    : exactTemplateDraft(projectId, weldId);
}

export async function saveSafeWeldInspection(
  projectIdOrWeldId: string,
  weldIdOrPayload: string | RuntimeRecord,
  maybePayload?: RuntimeRecord,
): Promise<EvidenceInspectionRun> {
  const projectId =
    typeof weldIdOrPayload === "string" ? projectIdOrWeldId : undefined;
  const weldId =
    typeof weldIdOrPayload === "string" ? weldIdOrPayload : projectIdOrWeldId;
  const payload =
    (typeof weldIdOrPayload === "string" ? maybePayload : weldIdOrPayload) ||
    {};
  if (!Object.prototype.hasOwnProperty.call(payload, "expected_revision"))
    throw new Error(
      t("De inspectieversie ontbreekt. Laad de actuele inspectie voordat je opslaat."),
    );
  const rows = asArray<RuntimeRecord>(payload.results ?? payload.checks);
  if (!rows.length)
    throw new Error(
      t("Er zijn geen controlepunten. Koppel eerst een inspectietemplate."),
    );
  const overall = inspectionResultForApi(inspectionOverall(rows));
  const results = rows.map((row) => {
    const result = normalizeInspectionResult(row.result ?? row.status);
    if (result === "not_applicable" && !flag(row.allow_na))
      throw new Error(t("N.v.t. is niet toegestaan voor dit controlepunt."));
    return {
      ...row,
      criterion_key:
        row.criterion_key ||
        `${row.section_code || "inspection"}:${row.item_code || row.code}`,
      item_code: row.item_code || row.code,
      result: inspectionResultForApi(result),
      status: inspectionResultForApi(result),
      approved: result === "conform",
      applicable: result !== "not_applicable",
    };
  });
  const body = {
    ...payload,
    checks: results,
    results,
    weld_id: weldId,
    status: overall,
    overall_status: overall,
    result: overall,
  };
  const path = projectId
    ? `/projects/${projectId}/welds/${weldId}/inspection`
    : `/welds/${weldId}/inspection`;
  const saved = await apiRequest<unknown>(path, {
    method: "PUT",
    body: JSON.stringify(body),
  });
  const run = normalizeInspectionPayload(saved, projectId, weldId);
  if (!run?.persisted)
    throw new Error(
      t("De server heeft het opslaan niet bevestigd. Laad de actuele inspectie voordat je opnieuw opslaat."),
    );
  return run;
}
