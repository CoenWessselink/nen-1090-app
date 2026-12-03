import { t } from '@/i18n';
import { ApiError, apiRequest } from "@/api/client";

export type ProjectSourceKind = "wps" | "materials" | "welders";
export type ProjectSource = {
  id: string;
  code?: string;
  name?: string;
  title?: string;
  is_active?: boolean;
  certificate_no?: string;
  document_no?: string;
};

function sources(payload: unknown): ProjectSource[] {
  const record =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  const rows = Array.isArray(payload) ? payload : record.items;
  if (!Array.isArray(rows) || record.success === false)
    throw new ApiError(t("De projectbronnen kunnen niet worden geladen."), 502);
  return rows as ProjectSource[];
}

export async function getProjectSources(
  projectId: string,
  kind: ProjectSourceKind,
) {
  return sources(await apiRequest(`/projects/${projectId}/selected/${kind}`));
}

export async function getAvailableProjectSources(kind: ProjectSourceKind) {
  return sources(await apiRequest(`/settings/${kind}`));
}

export function linkProjectSource(
  projectId: string,
  kind: ProjectSourceKind,
  id: string,
) {
  const field = {
    wps: "wps_id",
    materials: "material_id",
    welders: "welder_id",
  }[kind];
  return apiRequest(`/projects/${projectId}/selected/${kind}`, {
    method: "POST",
    body: JSON.stringify({ [field]: id }),
  });
}

export function unlinkProjectSource(
  projectId: string,
  kind: ProjectSourceKind,
  id: string,
) {
  return apiRequest(`/projects/${projectId}/selected/${kind}/${id}`, {
    method: "DELETE",
  });
}
