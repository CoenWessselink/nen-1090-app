import { t } from '@/i18n';
import { apiRequest, listRequest } from "@/api/client";
import {
  normalizeInspectionPayload,
  type EvidenceInspectionRun,
} from "@/api/inspectionRuntime";

export type WorkItem = {
  id: string;
  project_id: string;
  project_name?: string;
  project_number?: string;
  weld_id?: string;
  title: string;
  next_action?: string;
  status: string;
  updated_at?: string;
  kind: string;
  completed_checks?: number;
  total_checks?: number;
};
export type WorkQueue = {
  total?: number;
  has_more?: boolean;
  items: WorkItem[];
  counts: {
    open_inspections?: number;
    nonconformities?: number;
    documents_to_review?: number;
    draft_dossiers?: number;
  };
  last_saved_inspection: WorkItem | null;
};
export const getWorkQueue = (signal?: AbortSignal) =>
  apiRequest<WorkQueue>("/dashboard/work-queue?limit=500", {signal});

export type HistoryEntry = {
  template_presentation?: unknown;
  id: string;
  action: string;
  entity_type?: string;
  entity_id?: string;
  actor_id?: string;
  actor_name?: string;
  created_at: string;
  summary?: string;
  revision?: string;
  details?: Record<string, unknown>;
  snapshot?: Record<string, unknown>;
};
export const getProjectHistory = (projectId: string, cursor?: string) =>
  listRequest<{ items: HistoryEntry[]; next_cursor?: string | null }>(
    `/projects/${projectId}/history`,
    { cursor },
  );
export const getInspectionHistory = (projectId: string, weldId: string) =>
  apiRequest<{ items: HistoryEntry[] }>(
    `/projects/${projectId}/welds/${weldId}/inspection/history`,
  );

export type RepairRecord = {
  id: string;
  description: string;
  created_at?: string;
  actor_name?: string;
  status?: string;
  evidence_attachment_ids?: string[];
  criterion_keys?: string[];
};
export type RepairResponse = {
  repair: RepairRecord;
  inspection: EvidenceInspectionRun;
};
function inspectionResponse(
  data: { repair: RepairRecord; inspection: unknown },
  projectId: string,
  weldId: string,
): RepairResponse {
  const inspection = normalizeInspectionPayload(
    data.inspection,
    projectId,
    weldId,
  );
  if (!inspection)
    throw new Error(
      t("De server gaf geen inspectie terug. Vernieuw de las voordat je verdergaat."),
    );
  return { repair: data.repair, inspection };
}
export async function registerRepair(
  projectId: string,
  weldId: string,
  payload: {
    expected_revision: string;
    description: string;
    evidence_attachment_ids: string[];
    criterion_keys: string[];
  },
) {
  const data = await apiRequest<{ repair: RepairRecord; inspection: unknown }>(
    `/projects/${projectId}/welds/${weldId}/inspection/repairs`,
    { method: "POST", body: JSON.stringify(payload) },
  );
  return inspectionResponse(data, projectId, weldId);
}
export async function startReinspection(
  projectId: string,
  weldId: string,
  payload: { expected_revision: string; repair_id: string; reason: string },
) {
  const data = await apiRequest<{ repair: RepairRecord; inspection: unknown }>(
    `/projects/${projectId}/welds/${weldId}/inspection/reinspections`,
    { method: "POST", body: JSON.stringify(payload) },
  );
  return inspectionResponse(data, projectId, weldId);
}
export type ReviewRecord = {
  id: string;
  decision: "approved" | "changes_requested";
  reason: string;
  actor_id?: string;
  actor_name?: string;
  created_at?: string;
  revision?: string;
  acknowledged_sections?: string[];
};
export type ReleaseRecord = {
  id: string;
  actor_id?: string;
  actor_name?: string;
  released_at: string;
  revision: string;
  source_hash: string;
  review_id: string;
};
export type DossierReview = {
  report_basis?: { manufacturer: string; acceptance_level: string };
  project_id: string;
  revision: string;
  source_hash: string;
  status: "draft" | "in_review" | "changes_requested" | "approved" | "released";
  blockers: Array<{
    code: string;
    message: string;
    entity_type?: string;
    entity_id?: string;
    section?: string;
  }>;
  requirements: Array<{
    key: string;
    label: string;
    satisfied: boolean;
    details?: unknown;
  }>;
  latest_review: ReviewRecord | null;
  release: ReleaseRecord | null;
  can_review: boolean;
  can_release: boolean;
};
export const getDossierReview = (projectId: string) =>
  apiRequest<DossierReview>(`/projects/${projectId}/ce/review`);
export const reviewDossier = (
  projectId: string,
  payload: {
    expected_revision: string;
    decision: "approved" | "changes_requested";
    reason: string;
    acknowledged_sections: string[];
  },
) =>
  apiRequest<DossierReview>(`/projects/${projectId}/ce/reviews`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
export const releaseDossier = (
  projectId: string,
  payload: { expected_revision: string; review_id: string; reason: string },
) =>
  apiRequest<DossierReview>(`/projects/${projectId}/ce/releases`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
