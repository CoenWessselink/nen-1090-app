import type { EvidenceInspectionItem, EvidenceInspectionRun } from '@/api/inspectionRuntime';
import { criterionKey, inspectionItems } from '../inspectionFormModel';
import { normalizeInspectionResult } from '../inspectionEvidence';

export type InspectionInput = {
  results: EvidenceInspectionItem[];
  expected_revision: string | null;
  notes: string;
  remarks: string;
  template_id?: string | number;
};
export type LocalProof = { id: string; file: File };
export type PendingInspection = {
  id: string;
  owner: string;
  projectId: string;
  weldId: string;
  label: string;
  created: number;
  stamp: string;
  state: 'pending' | 'conflict' | 'review' | 'uncertain';
  input: InspectionInput;
  source: string;
  files: LocalProof[];
  uploading?: string;
};

export const temporaryId = (id: string) => id.startsWith('local-proof:');
export const entryId = (owner: string, project: string, weld: string) => JSON.stringify([owner,project,weld]);

// A browser may serve several companies. Do not write a profile, session or login credential to storage.
export async function identityKey(email: string, tenant: string | number) {
  if (!email?.trim() || !String(tenant ?? '').trim()) return '';
  const input = JSON.stringify([email.trim().toLowerCase(), String(tenant)]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export function inspectionSource(run: EvidenceInspectionRun) {
  // A draft without an earlier inspection still needs a stable template and the same checks.
  const snapshot = (run as {template_snapshot?: Record<string,unknown>}).template_snapshot;
  return JSON.stringify([run.template_id, run.template_version, snapshot?.source_hash, snapshot?.project_snapshot_id,
    inspectionItems(run).map(r => [criterionKey(r), r.input_type, r.required, r.requires_document,
      r.requires_photo, r.allow_na, r.requires_comment_on_fail])]);
}

export function revisionMatches(entry: PendingInspection, live: EvidenceInspectionRun) {
  return String(live.project_id) === entry.projectId && String(live.weld_id) === entry.weldId &&
    live.revision === entry.input.expected_revision && (!live.persisted || Boolean(live.revision)) &&
    inspectionSource(live) === entry.source;
}

export function allEvidenceLinked(entry: PendingInspection) {
  return !entry.files.length && !entry.input.results.some(r=>r.evidence_attachment_ids?.some(temporaryId));
}

export function applyEvidence(entry: PendingInspection, id: string, uploaded: string[]): PendingInspection {
  const results = entry.input.results.map(row => ({
    ...row, evidence_attachment_ids: [...new Set((row.evidence_attachment_ids ?? []).flatMap(ref => ref === id ? uploaded : [ref]))]
  }));
  return {...entry, uploading: undefined, files: entry.files.filter(f => f.id !== id), input: {...entry.input, results}};
}

export function sameResult(entry: PendingInspection, live: EvidenceInspectionRun) {
  if (!live.persisted || !live.revision || !allEvidenceLinked(entry) ||
      String(live.project_id) !== entry.projectId || String(live.weld_id) !== entry.weldId ||
      entry.source !== inspectionSource(live) || (live.notes || '') !== entry.input.notes) return false;
  const evidence = (rows: EvidenceInspectionItem[]) => JSON.stringify(rows.map(row => [
    criterionKey(row), normalizeInspectionResult(row.result), row.comment || '', String(row.measured_value ?? ''),
    [...(row.evidence_attachment_ids ?? [])].sort()
  ]));
  return evidence(entry.input.results) === evidence(inspectionItems(live));
}

// Some WebKit storage modes reject native File objects even when IndexedDB is available.
// Read each attachment before starting the transaction, so an unreadable file cannot
// commit a partial inspection. Preserve bytes, MIME type and name without re-encoding.
type StoredProof = {id: string; name: string; type: string; modified: number; bytes: ArrayBuffer};
type StoredInspection = Omit<PendingInspection, 'files'> & {files: (StoredProof | LocalProof)[]};

async function storeProof({id, file}: LocalProof): Promise<StoredProof> {
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength !== file.size) throw new DOMException('Incomplete file', 'NotReadableError');
  return {id, name: file.name, type: file.type, modified: file.lastModified, bytes};
}
function loadInspection(row: StoredInspection): PendingInspection {
  const files = row.files.map(proof => 'file' in proof ? proof : {
    id: proof.id,
    file: new File([proof.bytes], proof.name, {type: proof.type, lastModified: proof.modified}),
  });
  return {...row, files};
}

let connection: Promise<IDBDatabase> | undefined;
function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('wip-inspection-outbox', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('outbox', {keyPath: 'id'}).createIndex('owner', 'owner');
      };
      req.onsuccess = () => {
        req.result.onversionchange = () => {req.result.close();connection = undefined;};
        resolve(req.result);
      };
      req.onerror = req.onblocked = () => reject(new Error('Storage unavailable'));
    }).catch(error => {connection = undefined;throw error;});
  }
  return connection;
}
export async function readOutbox(owner: string): Promise<PendingInspection[]> {
  const db = await database();
  return new Promise((resolve,reject) => {
    const req = db.transaction('outbox').objectStore('outbox').index('owner').getAll(owner);
    req.onsuccess = () => {
      try {
        const entries = (req.result as StoredInspection[]).filter(row =>
          row.owner === owner && row.id === entryId(owner, row.projectId, row.weldId));
        resolve(entries.sort((a,b) => a.created-b.created).map(loadInspection));
      } catch (error) { reject(error); }
    };
    req.onerror = () => reject(req.error);
  });
}

// Compare and replace in ONE transaction. Never drop older rows on quota errors or concurrent edits.
export async function changeOutbox(entry: PendingInspection, expected: string | null, remove = false) {
  const db = await database();
  const files = remove ? [] : await Promise.all(entry.files.map(storeProof));
  return new Promise<PendingInspection>((resolve,reject) => {
    const next = {...entry,stamp: crypto.randomUUID()};
    const tx = db.transaction('outbox','readwrite');
    const table = tx.objectStore('outbox');
    const req = table.get(entry.id);
    req.onsuccess = () => {
      if ((req.result?.stamp ?? null) !== expected) {tx.abort();return;}
      if (remove) table.delete(entry.id);
      else table.put({...next,files});
    };
    tx.onabort = () => reject(tx.error || new Error('Concurrent edit'));
    tx.oncomplete = () => resolve(next);
  });
}
