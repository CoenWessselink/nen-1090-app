import { t } from '@/i18n';
import { apiRequest } from "./client";
import { uploadMany } from "./upload";
import { runtimeTrace } from "@/utils/runtimeTracing";
import type { ListParams } from "@/types/api";

type RuntimeRecord = Record<string, unknown>;

function asRecord(value: unknown): RuntimeRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as RuntimeRecord)
    : {};
}

function withQuery(path: string, params?: ListParams): string {
  if (!params) return path;
  const sp = new URLSearchParams();
  Object.entries(params as Record<string, unknown>).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    sp.set(key, String(value));
  });
  const qs = sp.toString();
  return qs ? `${path}?${qs}` : path;
}

function trace(event: string, payload?: Record<string, unknown>) {
  runtimeTrace(event, { domain: "welds", ...(payload || {}) });
}

function resolveCreateInput(projectIdOrPayload: unknown, payload?: unknown) {
  if (payload !== undefined)
    return { projectId: String(projectIdOrPayload), payload };
  const source = asRecord(projectIdOrPayload || {});
  return {
    projectId: String(source.project_id || source.projectId || ""),
    payload: projectIdOrPayload,
  };
}

export function getWelds(projectId?: string | number | ListParams) {
  if (typeof projectId === "string" || typeof projectId === "number") {
    trace("CANONICAL_WELD_LIST_USED", { projectId });
    return apiRequest(`/projects/${projectId}/welds`);
  }
  return apiRequest(withQuery("/welds", projectId as ListParams | undefined));
}

export function getWeld(projectId: string | number, weldId: string | number) {
  trace("CANONICAL_WELD_ENDPOINT_USED", { projectId, weldId });
  return apiRequest(`/projects/${projectId}/welds/${weldId}`);
}

export async function createWeld(
  projectIdOrPayload: unknown,
  payload?: unknown,
  requestId?: string,
) {
  const resolved = resolveCreateInput(projectIdOrPayload, payload);
  trace("WELD_CREATE_REQUEST", { projectId: resolved.projectId });
  const body = { ...asRecord(resolved.payload) };
  if (!resolved.projectId)
    throw new Error(t("Kies eerst een project voor deze las."));
  return apiRequest(`/projects/${resolved.projectId}/welds`, {
    method: "POST",
    headers: requestId ? { "Idempotency-Key": requestId } : undefined,
    body: JSON.stringify(
      requestId ? { ...body, client_request_id: requestId } : body,
    ),
  });
}

export async function updateWeld(
  projectId: string | number,
  weldId: string | number,
  payload: unknown,
) {
  trace("WELD_UPDATE_REQUEST", { projectId, weldId });
  const body = { ...asRecord(payload) }; // Explicit selections are never replaced by an EXC guess.
  return apiRequest(`/projects/${projectId}/welds/${weldId}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function deleteWeld(
  projectId: string | number,
  weldId: string | number,
) {
  return apiRequest<void>(`/projects/${projectId}/welds/${weldId}`, {
    method: "DELETE",
  });
}

export function patchWeldStatus(
  projectId: string | number,
  weldId: string | number,
  status: string,
) {
  return updateWeld(projectId, weldId, { status });
}

export async function getWeldInspection(
  projectId: string | number,
  weldId: string | number,
) {
  const { getSafeWeldInspection } = await import("./inspectionRuntime");
  return getSafeWeldInspection(String(projectId), String(weldId));
}
export async function getWeldInspections(
  projectId: string | number,
  weldId: string | number,
) {
  const inspection = await getWeldInspection(projectId, weldId);
  return inspection ? [inspection] : [];
}
export async function createWeldInspection(
  projectId: string | number,
  weldId: string | number,
  payload: unknown,
) {
  const { saveWeldInspection } = await import("./norms");
  return saveWeldInspection(
    String(projectId),
    String(weldId),
    asRecord(payload),
  );
}

export const updateWeldInspection = createWeldInspection;
export const saveWeldInspection = createWeldInspection;

export function uploadWeldAttachment(
  projectId: string | number,
  weldId: string | number,
  files: FormData | File | File[],
) {
  trace("WELD_ATTACHMENT_UPLOAD", { projectId, weldId });
  return uploadMany(`/projects/${projectId}/welds/${weldId}/photos`, files, {
    project_id: String(projectId),
    weld_id: String(weldId),
    kind: "photo",
  });
}

export function uploadWeldEvidence(
  projectId: string,
  weldId: string,
  file: File,
) {
  const kind = file.type.startsWith("image/") ? "photos" : "attachments";
  return uploadMany(`/projects/${projectId}/welds/${weldId}/${kind}`, file, {
    project_id: projectId,
    weld_id: weldId,
  });
}

export const uploadWeldPhoto = uploadWeldAttachment;
export const uploadWeldPhotos = uploadWeldAttachment;

export function getWeldAttachments(
  projectId: string | number,
  weldId: string | number,
) {
  return apiRequest(`/projects/${projectId}/welds/${weldId}/attachments`);
}

export function getWeldCompliance(
  projectId: string | number,
  weldId: string | number,
) {
  return apiRequest(`/projects/${projectId}/welds/${weldId}/compliance`);
}

export function getWeldDefects(
  projectId: string | number,
  weldId: string | number,
) {
  return apiRequest(`/projects/${projectId}/welds/${weldId}/defects`);
}

export function resetWeldToNorm(
  projectId: string | number,
  weldId: string | number,
) {
  return apiRequest(`/projects/${projectId}/welds/${weldId}/reset-to-norm`, {
    method: "POST",
  });
}

export function bulkApproveWelds(
  projectId: string | number,
  weldIds: Array<string | number>,
) {
  return apiRequest(`/projects/${projectId}/conform-all`, {
    method: "POST",
    body: JSON.stringify({ weld_ids: weldIds }),
  });
}

export function conformWeld(
  projectId: string | number,
  weldId: string | number,
) {
  return patchWeldStatus(projectId, weldId, "conform");
}

export function copyWeld(
  projectId: string | number,
  weldId: string | number,
  weldNumber?: string,
) {
  return apiRequest(`/projects/${projectId}/welds/${weldId}/copy`, {
    method: "POST",
    body: JSON.stringify({ weld_number: weldNumber }),
  });
}
