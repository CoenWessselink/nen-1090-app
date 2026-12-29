import { validateFile } from '@/api/upload';
import type { LocalProof } from './offline/inspectionOutbox';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { t } from '@/i18n';
import { uploadWeldEvidence } from '@/api/welds';
import { fileKey } from '@/features/mobile/uploadQueue';
import { uploadedAttachmentIds } from './criterionEvidence';

export type CriterionUpload = {
  key: string;
  file: File;
  criterion: string;
  label: string;
  proofId?: string;
  state: 'local' | 'pending' | 'uploading' | 'done' | 'failed' | 'unlinked';
  error?: string;
};

/** Freeze the owning criterion at selection time, including failed upload retries. */
export function useCriterionEvidence(projectId: string, weldId: string, onLinked: (key: string, ids: string[]) => void) {
  const cache = useQueryClient();
  const [entries, setEntries] = useState<CriterionUpload[]>([]);
  const entriesRef = useRef<CriterionUpload[]>([]);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  function update(key: string, changes: Partial<CriterionUpload>) {
    entriesRef.current = entriesRef.current.map(entry => entry.key === key ? { ...entry, ...changes } : entry);
    setEntries(entriesRef.current);
  }
  async function upload(selected: CriterionUpload[]) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      for (const entry of selected) {
        if (entry.state === 'done' || entry.state === 'unlinked') continue;
        update(entry.key, { state: 'uploading', error: undefined });
        try {
          if (!navigator.onLine) {
            validateFile(entry.file);
            const proofId='local-proof:'+crypto.randomUUID();
            update(entry.key,{state:'local',proofId});
            onLinked(entry.criterion,[proofId]);
            continue;
          }
          const result = await uploadWeldEvidence(projectId, weldId, entry.file);
          const ids = uploadedAttachmentIds(result);
          if (!ids.length) {
            // The server accepted a file. Never repeat that upload automatically.
            update(entry.key, { state: 'unlinked', error: t('Het bestand is geüpload, maar de koppeling kon niet worden bevestigd. Kies het bestand bij bestaand bewijs en verwijder daarna deze uploadselectie.') });
            continue;
          }
          onLinked(entry.criterion, ids);
          update(entry.key, { state: 'done' });
        } catch (error) {
          update(entry.key, { state: 'failed', error: error instanceof Error ? error.message : t('Upload mislukt. Probeer opnieuw.') });
        }
      }
      if (navigator.onLine) await cache.invalidateQueries({ queryKey: ['weld-attachments', projectId, weldId] });
    } finally { lock.current = false; setBusy(false); }
  }
  async function add(files: File[], criterion: string, label: string) {
    if (lock.current) return;
    const known = new Set(entriesRef.current.map(entry => entry.key));
    const added: CriterionUpload[] = [];
    for (const file of files) {
      const key = `${criterion}:${fileKey(file)}`;
      if (known.has(key)) continue;
      known.add(key);
      added.push({ key, file, criterion, label, state: 'pending' });
    }
    entriesRef.current = [...entriesRef.current, ...added];
    setEntries(entriesRef.current);
    await upload(added);
  }
  function remove(key: string) {
    if (lock.current) return;
    entriesRef.current = entriesRef.current.filter(entry => entry.key !== key);
    setEntries(entriesRef.current);
  }
  function restore(files:LocalProof[]){
    entriesRef.current=files.map(f=>({key:f.id,proofId:f.id,file:f.file,criterion:'',label:f.file.name,state:'local'}));
    setEntries(entriesRef.current);
  }
  const localFiles = entries.flatMap(e=>e.state==='local' && e.proofId ? [{id:e.proofId,file:e.file}] : []);
  return { entries, busy, localFiles, restore, pending: entries.filter(entry => entry.state !== 'done' && entry.state !== 'local').length,
    add, remove, retry: () => upload(entriesRef.current.filter(entry => entry.state === 'failed' || entry.state === 'pending')) };
}
