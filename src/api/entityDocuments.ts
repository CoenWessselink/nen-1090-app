import { t } from '@/i18n';
import client, { downloadRequest } from '@/api/client';
import { listMasterDataAttachments, uploadMasterDataAttachment } from '@/api/masterdata-attachments';
import { listWelderCertificates, uploadWelderCertificate } from '@/api/welders';
import { listWeldCoordinatorCertificates, uploadWeldCoordinatorCertificate } from '@/api/weldCoordinatorAttachments';

export type EntityDocumentScope = 'welder' | 'wps' | 'material' | 'weld-coordinator';

export type EntityDocument = {
  id: string;
  filename: string;
  mime_type?: string | null;
  size_bytes?: number;
  uploaded_at?: string | null;
  kind?: string;
  scope_type?: string;
  scope_id?: string;
  download_url?: string;
  url?: string;
};

type EntityDocumentListResponse = EntityDocument[] | { items?: EntityDocument[]; data?: EntityDocument[]; documents?: EntityDocument[] };

function normalizeDocuments(payload: EntityDocumentListResponse | null | undefined): EntityDocument[] {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.items)) return payload.items;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.documents)) return payload.documents;
  return [];
}

export const listEntityDocuments = async (scopeType: EntityDocumentScope, entityId: string, _kind?: string) => {
  if (scopeType === 'welder') {
    const payload = await listWelderCertificates(entityId);
    return normalizeDocuments(payload as EntityDocumentListResponse);
  }
  if (scopeType === 'wps' || scopeType === 'material') {
    const payload = await listMasterDataAttachments(scopeType === 'material' ? 'materials' : 'wps', entityId);
    return normalizeDocuments(payload as EntityDocumentListResponse);
  }
  if (scopeType === 'weld-coordinator') {
    const payload = await listWeldCoordinatorCertificates(entityId);
    return normalizeDocuments(payload as EntityDocumentListResponse);
  }
  return [];
};

export class EntityUploadError extends Error {
  constructor(message: string, public remainingFiles: File[], public completed: number) { super(message); this.name = 'EntityUploadError'; }
}
export const uploadEntityDocuments = async (scopeType: EntityDocumentScope, entityId: string, files: File[] | FileList, _kind = 'document') => {
  const fileList = Array.from(files);
  for (let index = 0; index < fileList.length; index += 1) {
    try {
      const file = fileList[index];
      if (scopeType === 'welder') await uploadWelderCertificate(entityId, file);
      else if (scopeType === 'weld-coordinator') await uploadWeldCoordinatorCertificate(entityId, file);
      else await uploadMasterDataAttachment(scopeType === 'material' ? 'materials' : 'wps', entityId, file);
    } catch (error) {
      throw new EntityUploadError(t("{value0} van {value1} bestanden opgeslagen. {value2}", { value0: index, value1: fileList.length, value2: error instanceof Error ? error.message : t("Upload mislukt.") }), fileList.slice(index), index);
    }
  }
  // Uploaded files are authoritative even if the following list refresh fails.
  return { completed: fileList.length };
};

export const deleteEntityDocument = (documentId: string) =>
  client.delete(`/attachments/${documentId}`);

export const downloadEntityDocument = (documentId: string) =>
  downloadRequest(`/attachments/${documentId}/download`);
