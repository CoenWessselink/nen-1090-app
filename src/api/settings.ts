import { t } from '@/i18n';
import {
  ApiError,
  apiRequest,
  firstSuccessfulListRequest,
  listRequest,
} from '@/api/client';
import { getNormRuntime, normRuntimeTemplatesAsList } from '@/api/normRuntime';
import type { Tenant } from '@/types/domain';

export type MasterDataItem = Record<string, unknown>;

type MasterDataListResponse =
  | MasterDataItem[]
  | {
      items?: MasterDataItem[];
      data?: MasterDataItem[];
      results?: MasterDataItem[];
      total?: number;
      page?: number;
      limit?: number;
      counts?: Record<string, number>;
      runtime_mode?: string;
      degraded?: boolean;
    };

type TenantListResponse =
  | Tenant[]
  | {
      items?: Tenant[];
      data?: Tenant[];
      results?: Tenant[];
      total?: number;
      page?: number;
      limit?: number;
    };

function normalizeItems(
  payload: MasterDataListResponse | null | undefined,
): MasterDataItem[] {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.items)) return payload.items;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.results)) return payload.results;
  return [];
}

function normalizeMutationResponse(payload: unknown): MasterDataItem {
  if (!payload || typeof payload !== 'object') return {};
  const record = payload as Record<string, unknown>;
  if (record.data && typeof record.data === 'object')
    return record.data as MasterDataItem;
  if (record.item && typeof record.item === 'object')
    return record.item as MasterDataItem;
  return record;
}

function normalizeCompanySettingsResponse(payload: unknown): MasterDataItem {
  if (!payload || typeof payload !== 'object') return {};
  const record = payload as Record<string, unknown>;
  if (record.item && typeof record.item === 'object')
    return record.item as MasterDataItem;
  if (
    record.data &&
    typeof record.data === 'object' &&
    !Array.isArray(record.data)
  )
    return record.data as MasterDataItem;
  if (record.company && typeof record.company === 'object')
    return record.company as MasterDataItem;
  return record;
}

async function mutationRequest(
  path: string,
  method: 'POST' | 'PATCH' | 'PUT',
  payload?: Record<string, unknown>,
) {
  const body = payload === undefined ? undefined : JSON.stringify(payload);
  try {
    const response = await apiRequest<unknown>(path, { method, body });
    return normalizeMutationResponse(response);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 405) throw error;
    if (method === 'POST') throw error;
    const alternate: 'PATCH' | 'PUT' = method === 'PATCH' ? 'PUT' : 'PATCH';
    const fallback = await apiRequest<unknown>(path, {
      method: alternate,
      body,
    });
    return normalizeMutationResponse(fallback);
  }
}

export function getTenants() {
  return listRequest<TenantListResponse>('/platform/tenants');
}

export async function getSettings() {
  const [wps, materials, welders, templates] = await Promise.all([
    getWps(),
    getMaterials(),
    getWelders(),
    getInspectionTemplates(),
  ]);
  return {
    wps: normalizeItems(wps),
    materials: normalizeItems(materials),
    welders: normalizeItems(welders),
    inspection_templates: normalizeItems(templates),
  };
}

export function getWps() {
  return listRequest<MasterDataListResponse>('/settings/wps');
}

export function createWps(payload: Record<string, unknown>) {
  return mutationRequest('/settings/wps', 'POST', payload);
}

export function updateWps(
  wpsId: string | number,
  payload: Record<string, unknown>,
) {
  return mutationRequest(`/settings/wps/${wpsId}`, 'PATCH', payload);
}

export function deleteWps(wpsId: string | number) {
  return apiRequest<void>(`/settings/wps/${wpsId}`, { method: 'DELETE' });
}

const defaultListParams = { page: 1, limit: 200 } as const;

export async function getClients() {
  const payload = await firstSuccessfulListRequest<MasterDataListResponse>(
    ['/settings/clients', '/clients', '/customers'],
    defaultListParams,
  );
  return payload ?? { items: [], total: 0, page: 1, limit: 25 };
}

export function getProcesses() {
  return listRequest<MasterDataListResponse>('/settings/processes');
}

export function getMaterials() {
  return listRequest<MasterDataListResponse>(
    '/settings/materials',
    defaultListParams,
  );
}

export function createMaterial(payload: Record<string, unknown>) {
  return mutationRequest('/settings/materials', 'POST', payload);
}

export function updateMaterial(
  materialId: string | number,
  payload: Record<string, unknown>,
) {
  return mutationRequest(`/settings/materials/${materialId}`, 'PATCH', payload);
}

export function deleteMaterial(materialId: string | number) {
  return apiRequest<void>(`/settings/materials/${materialId}`, {
    method: 'DELETE',
  });
}

export function getWelders() {
  return listRequest<MasterDataListResponse>('/settings/welders');
}

export function createWelder(payload: Record<string, unknown>) {
  return mutationRequest('/settings/welders', 'POST', payload);
}

export function updateWelder(
  welderId: string | number,
  payload: Record<string, unknown>,
) {
  return mutationRequest(`/settings/welders/${welderId}`, 'PATCH', payload);
}

export function deleteWelder(welderId: string | number) {
  return apiRequest<void>(`/settings/welders/${welderId}`, {
    method: 'DELETE',
  });
}

export async function getInspectionTemplates() {
  return normRuntimeTemplatesAsList(await getNormRuntime());
}

export function createInspectionTemplate(payload: Record<string, unknown>) {
  return mutationRequest('/settings/inspection-templates', 'POST', payload);
}

export function updateInspectionTemplate(
  templateId: string | number,
  payload: Record<string, unknown>,
) {
  return mutationRequest(
    `/settings/inspection-templates/${templateId}`,
    'PATCH',
    payload,
  );
}

export function deleteInspectionTemplate(
  templateId: string | number,
  expectedRevision?: string,
) {
  if (!expectedRevision)
    throw new Error(t("De templateversie ontbreekt. Laad de template opnieuw."));
  return apiRequest<void>(
    `/settings/inspection-templates/${templateId}?expected_revision=${encodeURIComponent(expectedRevision)}`,
    {
      method: 'DELETE',
    },
  );
}

export function duplicateInspectionTemplate(templateId: string | number) {
  return mutationRequest(
    `/settings/inspection-templates/${templateId}/duplicate`,
    'POST',
  );
}

export function getWeldCoordinators() {
  return listRequest<MasterDataListResponse>('/settings/weld-coordinators');
}

export function createWeldCoordinator(payload: Record<string, unknown>) {
  return mutationRequest('/settings/weld-coordinators', 'POST', payload);
}

export function updateWeldCoordinator(
  coordinatorId: string | number,
  payload: Record<string, unknown>,
) {
  return mutationRequest(
    `/settings/weld-coordinators/${coordinatorId}`,
    'PATCH',
    payload,
  );
}

export function deleteWeldCoordinator(coordinatorId: string | number) {
  return apiRequest<void>(`/settings/weld-coordinators/${coordinatorId}`, {
    method: 'DELETE',
  });
}

export async function getCompanySettings() {
  const response = await apiRequest<unknown>('/settings/company');
  return normalizeCompanySettingsResponse(response);
}

export async function updateCompanySettings(payload: Record<string, unknown>) {
  const response = await mutationRequest('/settings/company', 'PUT', payload);
  return normalizeCompanySettingsResponse(response);
}

export async function uploadCompanyLogo(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  const response = await apiRequest<unknown>('/settings/company/logo', {
    method: 'POST',
    body: formData,
  });
  return normalizeCompanySettingsResponse(response);
}
