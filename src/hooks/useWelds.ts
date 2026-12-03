import { t } from '@/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bulkApproveWelds, conformWeld, copyWeld, createWeld, deleteWeld, getWeld, getWeldAttachments, getWeldCompliance, getWeldDefects, getWeldInspections, getWelds, patchWeldStatus, resetWeldToNorm, updateWeld, uploadWeldAttachment } from '@/api/welds';
import { normalizeListResponse } from '@/utils/api';
import type { ListParams } from '@/types/api';
import type { WeldFormValues } from '@/types/forms';
import { useAuthStore } from '@/app/store/auth-store';
import { invalidateProjectCeCompliance } from '@/utils/queryInvalidation';

function ensureWeldId(value: string | number | undefined, action: string) {
  if (value === undefined || value === null || value === '') {
    throw new Error(t("Geen weldId beschikbaar voor {value0}.", { value0: action }));
  }
  return value;
}

export function useWelds(params?: ListParams, enabled = true) {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const hasSession = Boolean(token || user);
  return useQuery({
    queryKey: ['welds', params, token, user?.tenantId, user?.email],
    queryFn: async () => normalizeListResponse(await getWelds(params)),
    enabled: hasSession && enabled,
    staleTime: 1000 * 30,
  });
}

export function useWeld(projectId?: string | number, weldId?: string | number) {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const hasSession = Boolean(token || user);
  return useQuery({
    queryKey: ['weld', projectId, weldId, token, user?.tenantId, user?.email],
    queryFn: async () => await getWeld(String(projectId), String(weldId)),
    enabled: hasSession && Boolean(projectId) && Boolean(weldId),
    staleTime: 1000 * 30,
  });
}

export function useWeldInspections(projectId?: string | number, weldId?: string | number) {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const hasSession = Boolean(token || user);
  return useQuery({
    queryKey: ['weld-inspections', projectId, weldId, token, user?.tenantId, user?.email],
    queryFn: async () => normalizeListResponse(await getWeldInspections(String(projectId), String(weldId))),
    enabled: hasSession && Boolean(projectId) && Boolean(weldId),
    staleTime: 1000 * 30,
  });
}

export function useWeldDefects(projectId?: string | number, weldId?: string | number) {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const hasSession = Boolean(token || user);
  return useQuery({
    queryKey: ['weld-defects', projectId, weldId, token, user?.tenantId, user?.email],
    queryFn: async () => normalizeListResponse(await getWeldDefects(String(projectId), String(weldId))),
    enabled: hasSession && Boolean(projectId) && Boolean(weldId),
    staleTime: 1000 * 30,
  });
}

export function useWeldAttachments(projectId?: string | number, weldId?: string | number) {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const hasSession = Boolean(token || user);
  return useQuery({
    queryKey: ['weld-attachments', projectId, weldId, token, user?.tenantId, user?.email],
    queryFn: async () => normalizeListResponse(await getWeldAttachments(String(projectId), String(weldId))),
    enabled: hasSession && Boolean(projectId) && Boolean(weldId),
    staleTime: 1000 * 30,
  });
}

export function useWeldCompliance(projectId?: string | number, weldId?: string | number) {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const hasSession = Boolean(token || user);
  return useQuery({
    queryKey: ['weld-compliance', projectId, weldId, token, user?.tenantId, user?.email],
    queryFn: async () => await getWeldCompliance(String(projectId), String(weldId)),
    enabled: hasSession && Boolean(projectId) && Boolean(weldId),
    staleTime: 1000 * 30,
  });
}

export function useCreateWeld() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: WeldFormValues) => await createWeld(payload),
    onSuccess: async (_data, variables) => {
      await qc.invalidateQueries({ queryKey: ['welds'] });
      await qc.invalidateQueries({ queryKey: ['project-welds'] });
      invalidateProjectCeCompliance(qc, variables.project_id);
    },
  });
}

export function useCopyWeld(projectId: string | number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ weldId, weldNumber }: { weldId: string | number; weldNumber?: string }) =>
      await copyWeld(projectId, ensureWeldId(weldId, t("kopiëren")), weldNumber),
    onSuccess: async (_d, v) => {
      await qc.invalidateQueries({ queryKey: ['welds'] });
      await qc.invalidateQueries({ queryKey: ['project-welds', projectId] });
      await qc.invalidateQueries({ queryKey: ['weld', projectId, v.weldId] });
      invalidateProjectCeCompliance(qc, projectId);
    },
  });
}

export function useUpdateWeld(projectId: string | number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ weldId, payload }: { weldId: string | number; payload: WeldFormValues }) =>
      await updateWeld(projectId, ensureWeldId(weldId, 'bewerken'), payload),
    onSuccess: async (_d, v) => {
      await qc.invalidateQueries({ queryKey: ['welds'] });
      await qc.invalidateQueries({ queryKey: ['project-welds', projectId] });
      await qc.invalidateQueries({ queryKey: ['weld', projectId, v.weldId] });
      invalidateProjectCeCompliance(qc, projectId);
    },
  });
}

export function useDeleteWeld(projectId: string | number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (weldId: string | number) => await deleteWeld(projectId, ensureWeldId(weldId, 'verwijderen')),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['welds'] });
      await qc.invalidateQueries({ queryKey: ['project-welds', projectId] });
      invalidateProjectCeCompliance(qc, projectId);
    },
  });
}

export function useResetWeldToNorm(projectId: string | number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (weldId: string | number) => await resetWeldToNorm(projectId, ensureWeldId(weldId, 'reset')),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['welds'] });
      await qc.invalidateQueries({ queryKey: ['project-welds', projectId] });
      invalidateProjectCeCompliance(qc, projectId);
    },
  });
}

export function useConformWeld(projectId: string | number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (weldId: string | number) => await conformWeld(projectId, ensureWeldId(weldId, t("conform zetten"))),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['welds'] });
      await qc.invalidateQueries({ queryKey: ['project-welds', projectId] });
      invalidateProjectCeCompliance(qc, projectId);
    },
  });
}

export function useUploadWeldAttachment(projectId: string | number, weldId: string | number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: FormData) => await uploadWeldAttachment(projectId, ensureWeldId(weldId, 'upload'), payload),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['weld-attachments', projectId, weldId] });
      invalidateProjectCeCompliance(qc, projectId);
    },
  });
}

export function useBulkApproveWelds() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ projectId, weldIds }: { projectId: string | number; weldIds: Array<string | number> }) =>
      await bulkApproveWelds(projectId, weldIds),
    onSuccess: async (_data, variables) => {
      await qc.invalidateQueries({ queryKey: ['welds'] });
      await qc.invalidateQueries({ queryKey: ['project-welds'] });
      await qc.invalidateQueries({ queryKey: ['inspections'] });
      invalidateProjectCeCompliance(qc, variables.projectId);
    },
  });
}

export function usePatchWeldStatus(projectId: string | number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ weldId, status }: { weldId: string | number; status: 'conform' | 'defect' | 'gerepareerd' }) =>
      await patchWeldStatus(projectId, ensureWeldId(weldId, t("status wijzigen")), status),
    onSuccess: async (_d, v) => {
      await qc.invalidateQueries({ queryKey: ['welds'] });
      await qc.invalidateQueries({ queryKey: ['project-welds', projectId] });
      await qc.invalidateQueries({ queryKey: ['weld', projectId, v.weldId] });
      await qc.invalidateQueries({ queryKey: ['weld-inspections', projectId, v.weldId] });
      await qc.invalidateQueries({ queryKey: ['inspections'] });
      invalidateProjectCeCompliance(qc, projectId);
    },
  });
}
