/** The upload endpoint returns arrays; uploadMany may wrap those in another array. */
export function uploadedAttachmentIds(payload: unknown): string[] {
  if (Array.isArray(payload)) return [...new Set(payload.flatMap(uploadedAttachmentIds))];
  if (!payload || typeof payload !== 'object') return [];
  const record = payload as Record<string, unknown>;
  const id = record.attachment_id ?? record.id;
  if ((typeof id === 'string' || typeof id === 'number') && String(id)) return [String(id)];
  for (const key of ['items', 'attachments', 'photos', 'data', 'attachment']) {
    if (record[key]) return uploadedAttachmentIds(record[key]);
  }
  return [];
}
