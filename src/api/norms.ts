import { t } from '@/i18n';
import {
  ApiError,
  apiRequest,
  listRequest,
  optionalRequest,
} from "@/api/client";

export type NormSystem = {
  id: string;
  code: string;
  name: string;
  region?: string;
  description?: string;
  is_active?: boolean;
};
export type NormStandard = {
  id: string;
  code: string;
  title: string;
  version?: string;
  norm_system_id?: string;
  scope?: string;
  is_active?: boolean;
};
export type NormProfile = {
  id: string;
  code: string;
  name: string;
  region?: string;
  exc_class?: string;
  iso3834_level?: string;
  iso5817_level?: string;
  description?: string;
  is_active?: boolean;
  standards?: NormStandard[];
  templates?: InspectionTemplate[];
};
export type InspectionTemplateItem = {
  id?: string;
  code: string;
  label: string;
  title?: string;
  help_text?: string;
  norm_code?: string;
  norm_reference?: string;
  category?: string;
  input_type?: string;
  result_type?: string;
  required?: boolean;
  allow_na?: boolean;
  requires_photo?: boolean;
  requires_document?: boolean;
  requires_comment_on_fail?: boolean;
  options_json?: unknown;
  severity_on_fail?: string;
  result?: string;
  measured_value?: string;
  comment?: string;
  section_code?: string;
  group?: string;
  blocks_release?: boolean;
};
export type InspectionTemplateSection = {
  id?: string;
  code: string;
  name: string;
  phase?: string;
  sort_order?: number;
  items?: InspectionTemplateItem[];
};
export type InspectionTemplate = {
  template_presentation?: unknown;
  id: string;
  code: string;
  name: string;
  description?: string;
  template_type?: string;
  version?: number;
  sections?: InspectionTemplateSection[];
  items?: InspectionTemplateItem[];
  items_json?: InspectionTemplateItem[];
  item_count?: number;
  profile_code?: string;
  exc_class?: string;
  norm?: string;
  is_default?: boolean;
  is_locked?: boolean;
};
export type ProjectNormSelection = {
  id?: string;
  revision?: string;
  project_id?: string;
  norm_system_id?: string;
  norm_profile_id?: string;
  norm_profile?: NormProfile;
  profile?: NormProfile;
  exc_class?: string;
  iso3834_level?: string;
  iso5817_level?: string;
  snapshots?: Array<Record<string, unknown>>;
};
export type WeldInspectionRun = {
  template_presentation?: unknown;
  id?: string;
  project_id?: string;
  weld_id?: string;
  template_id?: string;
  template_name?: string;
  template_code?: string;
  template_version?: string | number;
  norm_name?: string;
  status?: string;
  overall_result?: string;
  notes?: string;
  sections?: InspectionTemplateSection[];
  results?: InspectionTemplateItem[];
  history?: Array<Record<string, unknown>>;
  attachments?: Array<Record<string, unknown>>;
};
export type CeNormCheck = {
  id: string;
  code: string;
  label: string;
  norm_code?: string;
  norm_reference?: string;
  required?: boolean;
  status?: string;
  comment?: string;
  document_id?: string;
  ok?: boolean;
  completed?: boolean;
};
export type QualityDashboard = {
  success?: boolean;
  project_id?: string;
  norm_profile?: { code?: string; name?: string };
  welds?: {
    total?: number;
    inspected?: number;
    conform?: number;
    in_control?: number;
    rejected?: number;
  };
  percentages?: { conform?: number; in_control?: number; rejected?: number };
  nonconformities?: { open?: number; closed?: number; critical?: number };
  ndt?: { required?: number; completed?: number; pending?: number };
  ce_readiness?: {
    required_checks?: number;
    completed_checks?: number;
    percentage?: number;
  };
};

function asArray<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  const record = payload as {
    items?: T[];
    data?: T[];
    results?: T[];
    checklist?: T[];
    validation?: { templates?: T[] };
  } | null;
  return (
    record?.items ||
    record?.data ||
    record?.results ||
    record?.checklist ||
    record?.validation?.templates ||
    []
  );
}

function currentProjectId(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return window.location.pathname.match(/\/projecten\/([^/]+)/)?.[1];
}

function normalizeTemplateItem(
  item: Record<string, unknown>,
  index: number,
): InspectionTemplateItem {
  const rule =
    item.acceptance_rule_json && typeof item.acceptance_rule_json === "object"
      ? (item.acceptance_rule_json as Record<string, unknown>)
      : {};
  return {
    ...item,
    id: String(item.id || item.code || index + 1),
    code: String(item.code || item.item_code || `CHECK_${index + 1}`),
    label: String(
      item.label || item.title || item.code || t("Controlepunt {value0}", { value0: index + 1 }),
    ),
    title: String(
      item.title || item.label || item.code || t("Controlepunt {value0}", { value0: index + 1 }),
    ),
    group: String(
      item.group || item.section_name || item.category || t("Algemeen"),
    ),
    norm_reference: String(item.norm_reference || item.norm || ""),
    required: Boolean(item.required ?? true),
    allow_na: Boolean(item.allow_na ?? false),
    requires_photo: Boolean(item.requires_photo ?? false),
    requires_document: Boolean(item.requires_document ?? false),
    blocks_release: Boolean(
      rule.blocks_ce_release ?? item.blocks_release ?? item.required ?? true,
    ),
    result: "uninspected",
  } as InspectionTemplateItem;
}

function normalizeTemplate(template: InspectionTemplate): InspectionTemplate {
  const directItems = Array.isArray(template.items_json)
    ? template.items_json
    : Array.isArray(template.items)
      ? template.items
      : [];
  const sectionItems = Array.isArray(template.sections)
    ? template.sections.flatMap((section) =>
        (section.items || []).map((item) => ({
          ...item,
          section_code: section.code,
          group: section.name,
        })),
      )
    : [];
  const items = (directItems.length ? directItems : sectionItems).map(
    (item, index) =>
      normalizeTemplateItem(item as Record<string, unknown>, index),
  );
  const sections =
    Array.isArray(template.sections) && template.sections.length
      ? template.sections.map((section) => ({
          ...section,
          name: section.name || section.code,
          items: (section.items || []).map((item, index) =>
            normalizeTemplateItem(
              { ...item, section_code: section.code, group: section.name },
              index,
            ),
          ),
        }))
      : [
          {
            id: `${template.code}-section`,
            code: "checks",
            name: t("Controlepunten"),
            phase: t("Inspection"),
            sort_order: 1,
            items,
          },
        ];
  return {
    ...template,
    id: String(template.id || template.code),
    code: String(template.code || template.id),
    name: String(template.name || template.code || t("Inspectietemplate")),
    exc_class: template.exc_class || "",
    norm: template.norm || "",
    items,
    items_json: items,
    item_count: Number(template.item_count || items.length || 0),
    sections,
  };
}

export async function getNormSystems() {
  return asArray<NormSystem>(await listRequest("/norms/systems"));
}
export async function getNormStandards(
  params?: Record<string, string | boolean | undefined>,
) {
  return asArray<NormStandard>(await listRequest("/norms/standards", params));
}
export async function getNormProfiles(
  params?: Record<string, string | boolean | undefined>,
) {
  return asArray<NormProfile>(await listRequest("/norms/profiles", params));
}
export async function getNormProfile(profileId: string) {
  return await apiRequest<NormProfile>(`/norms/profiles/${profileId}`);
}
export async function getNormTemplates(
  params?: Record<string, string | boolean | undefined>,
) {
  return asArray<InspectionTemplate>(
    await listRequest("/norms/templates", params),
  ).map(normalizeTemplate);
}
export async function getNormTemplate(templateId: string) {
  return normalizeTemplate(
    await apiRequest<InspectionTemplate>(`/norms/templates/${templateId}`),
  );
}

export async function seedNormEngine() {
  return apiRequest("/norms/seed", { method: "POST" });
}

function projectNormSelection(payload: unknown): ProjectNormSelection | null {
  if (payload === null) return null;
  if (!payload || typeof payload !== "object")
    throw new ApiError(
      t("De server gaf geen geldige projectnormkeuze terug."),
      502,
    );
  const envelope = payload as Record<string, unknown>;
  const item = "item" in envelope ? envelope.item : envelope;
  if (item === null) return null;
  if (!item || typeof item !== "object" || Array.isArray(item))
    throw new ApiError(
      t("De server gaf geen geldige projectnormkeuze terug."),
      502,
    );
  return {
    ...(item as ProjectNormSelection),
    ...(typeof envelope.revision === "string"
      ? { revision: envelope.revision }
      : {}),
  };
}

export async function getProjectNormSelection(projectId: string) {
  try {
    return projectNormSelection(
      await apiRequest<unknown>(`/projects/${projectId}/norm-selection`),
    );
  } catch (error) {
    if (error instanceof ApiError && [404, 501].includes(error.status))
      return null;
    throw error;
  }
}

export async function setProjectNormSelection(
  projectId: string,
  payload: Record<string, unknown>,
) {
  return projectNormSelection(
    await apiRequest<unknown>(`/projects/${projectId}/norm-selection`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  );
}

/** Legacy callers share the canonical revision-checked inspection implementation. */
export async function getWeldInspection(
  projectIdOrWeldId: string,
  maybeWeldId?: string,
) {
  const { getSafeWeldInspection } = await import("./inspectionRuntime");
  const projectId = maybeWeldId ? projectIdOrWeldId : currentProjectId();
  const weldId = maybeWeldId || projectIdOrWeldId;
  return projectId
    ? getSafeWeldInspection(projectId, weldId)
    : getSafeWeldInspection(weldId);
}
export async function saveWeldInspection(
  projectIdOrWeldId: string,
  weldIdOrPayload: string | Record<string, unknown>,
  maybePayload?: Record<string, unknown>,
) {
  const { saveSafeWeldInspection } = await import("./inspectionRuntime");
  const projectId =
    typeof weldIdOrPayload === "string"
      ? projectIdOrWeldId
      : currentProjectId();
  const weldId =
    typeof weldIdOrPayload === "string" ? weldIdOrPayload : projectIdOrWeldId;
  const payload =
    (typeof weldIdOrPayload === "string" ? maybePayload : weldIdOrPayload) ||
    {};
  if (!Object.prototype.hasOwnProperty.call(payload, "expected_revision"))
    throw new Error(
      t("De inspectieversie ontbreekt. Laad de actuele inspectie voordat je opslaat."),
    );
  return projectId
    ? saveSafeWeldInspection(projectId, weldId, payload)
    : saveSafeWeldInspection(weldId, payload);
}

export async function uploadWeldInspectionAttachment(
  projectIdOrWeldId: string,
  weldIdOrFormData: string | FormData,
  maybeFormData?: FormData,
) {
  const projectId =
    typeof weldIdOrFormData === "string"
      ? projectIdOrWeldId
      : currentProjectId();
  const weldId =
    typeof weldIdOrFormData === "string" ? weldIdOrFormData : projectIdOrWeldId;
  const formData =
    (typeof weldIdOrFormData === "string" ? maybeFormData : weldIdOrFormData) ||
    new FormData();
  if (!formData.has("kind")) formData.set("kind", "photo");
  if (projectId && !formData.has("project_id"))
    formData.set("project_id", projectId);
  if (!formData.has("weld_id")) formData.set("weld_id", weldId);
  const path = projectId
    ? `/projects/${projectId}/welds/${weldId}/photos`
    : `/welds/${weldId}/photos`;
  return await apiRequest<Record<string, unknown>>(path, {
    method: "POST",
    body: formData,
  });
}

export async function createWeldNonconformity(
  projectIdOrWeldId: string,
  weldIdOrPayload: string | Record<string, unknown>,
  maybePayload?: Record<string, unknown>,
) {
  const projectId =
    typeof weldIdOrPayload === "string"
      ? projectIdOrWeldId
      : currentProjectId();
  const weldId =
    typeof weldIdOrPayload === "string" ? weldIdOrPayload : projectIdOrWeldId;
  const payload =
    (typeof weldIdOrPayload === "string" ? maybePayload : weldIdOrPayload) ||
    {};
  return await optionalRequest<Record<string, unknown>>(
    [
      ...(projectId
        ? [`/projects/${projectId}/welds/${weldId}/nonconformities`]
        : []),
      `/welds/${weldId}/nonconformities`,
    ],
    { method: "POST", body: JSON.stringify(payload) },
  );
}

export const createWeldNonConformity = createWeldNonconformity;

export async function getCeDossierChecks(projectId: string) {
  return asArray<CeNormCheck>(
    await listRequest(`/projects/${projectId}/ce-dossier/checks`),
  );
}
export async function updateCeDossierCheck(
  projectId: string,
  checkId: string,
  payload: Record<string, unknown>,
) {
  return await apiRequest<CeNormCheck>(
    `/projects/${projectId}/ce-dossier/checks/${checkId}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}
export async function getProjectQualityDashboard(projectId: string) {
  return apiRequest<QualityDashboard>(
    `/projects/${projectId}/quality-dashboard`,
  );
}
