import type { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { getMe } from '@/api/auth';
import { getSafeWeldInspection, saveSafeWeldInspection, type EvidenceInspectionRun } from '@/api/inspectionRuntime';
import { uploadWeldEvidence } from '@/api/welds';
import { useAuthStore } from '@/app/store/auth-store';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import { invalidateProjectWorkflow } from '@/features/mobile/workflowCache';
import { uploadedAttachmentIds } from '../criterionEvidence';
import { allEvidenceLinked, applyEvidence, changeOutbox, entryId, identityKey, inspectionSource,
  readOutbox, revisionMatches, sameResult, temporaryId, type InspectionInput, type LocalProof,
  type PendingInspection } from './inspectionOutbox';

export function disconnected(error: unknown) {
  return (error instanceof ApiError && error.status === 0) ||
    (error instanceof TypeError && /fetch|network|load failed|offline/i.test(error.message));
}
export function localIdentity() {
  const {user,impersonation,token} = useAuthStore.getState();
  if (!token || impersonation || useSupportSessionStore.getState().session || !user?.email || !user.tenantId) return '';
  return JSON.stringify([user.email, String(user.tenantId)]);
}
type SyncView = {
  owner: string; entries: PendingInspection[]; syncing: boolean;
  status: 'idle' | 'complete' | 'unavailable' | 'account' | 'waiting';
};
export const initial: SyncView = {owner:'', entries:[], syncing:false, status:'idle'};

export class InspectionSync {
  private view = initial;
  private listeners = new Set<() => void>();
  private channel?: BroadcastChannel;
  private active = false;
  private running = false;
  private read = 0;
  private generation = 0;
  constructor(private cache: QueryClient, private identity: string) {}
  snapshot = () => this.view;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {this.listeners.delete(fn);};
  };
  private current = () => this.active && Boolean(this.identity) && this.identity === localIdentity();
  private publish(patch: Partial<SyncView>) {
    if (!this.current()) return;
    this.view = {...this.view,...patch};
    this.listeners.forEach(fn => fn());
  }
  private async refresh() {
    const n = ++this.read;
    if (!this.current() || !this.view.owner) return;
    const entries = await readOutbox(this.view.owner);
    if (n === this.read) this.publish({entries});
  }
  private wake = () => {
    if (!this.current()) return;
    this.refresh().then(this.sync).catch(()=>this.publish({status:'unavailable'}));
  };
  start() {
    if (!this.identity) return () => {};
    this.active = true;
    const generation = ++this.generation;
    const [email,tenant] = JSON.parse(this.identity);
    void identityKey(email,tenant).then(owner => {
      if (!this.current() || generation !== this.generation) return;
      this.publish({owner});
      this.wake();
    }).catch(()=>this.publish({status:'unavailable'}));
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('wip-outbox');
      this.channel.onmessage = this.wake;
    }
    window.addEventListener('online',this.wake);
    window.addEventListener('focus',this.wake);
    const interval = window.setInterval(()=>{
      if (navigator.onLine && this.view.entries.some(r=>r.state==='pending')) this.wake();
    },20000);
    return () => {
      this.active = false;
      this.generation++;
      this.channel?.close();
      window.removeEventListener('online',this.wake);
      window.removeEventListener('focus',this.wake);
      window.clearInterval(interval);
    };
  }
  async stage(projectId: string,weldId: string,label: string,run: EvidenceInspectionRun,
      input: InspectionInput,files: LocalProof[],replaces?: PendingInspection) {
    if (!this.current() || !this.view.owner || (run.persisted && !run.revision)) throw new Error('Owner unavailable');
    const owner = this.view.owner;
    const references = input.results.flatMap(r=>r.evidence_attachment_ids || []).filter(temporaryId);
    if (!references.every(id=>files.some(f=>f.id===id))) throw new Error('Missing evidence');
    const entry: PendingInspection = {
      id:entryId(owner,projectId,weldId),owner,projectId,weldId,label,created:Date.now(),
      stamp:'',state:'pending',input,files:files.filter(f=>references.includes(f.id)), source:inspectionSource(run)
    };
    const saved = await changeOutbox(entry,replaces?.stamp ?? null);
    this.read++;
    this.publish({entries:[...this.view.entries.filter(e=>e.id!==entry.id),saved],status:'idle'});
    this.changed();
    if (navigator.onLine) void this.sync();
  }
  private changed() {
    if (this.current()) this.channel?.postMessage('refresh');
  }
  async remove(row: PendingInspection) {
    if (!this.current() || row.owner !== this.view.owner || this.running) return false;
    try {
      await changeOutbox(row,row.stamp,true);
      this.publish({status:'idle'});
      await this.refresh();
      this.changed();
      return true;
    } catch {this.wake();return false;}
  }
  async retry(row: PendingInspection) {
    if (!this.current() || row.owner !== this.view.owner || this.running || row.state==='conflict') return;
    try {
      await changeOutbox({...row,uploading:undefined,state:'pending'},row.stamp);
      this.changed();
      this.wake();
    } catch {this.wake();}
  }
  private async confirmedOwner() {
    if (!this.current()) return false;
    const me = await getMe();
    const key = await identityKey(String(me?.email ?? ''),me?.tenant_id ?? me?.tenantId);
    return this.current() && Boolean(key) && key === this.view.owner;
  }
  private async success(row: PendingInspection, saved: EvidenceInspectionRun) {
    await changeOutbox(row,row.stamp,true);
    if (!this.current()) return;
    this.changed();
    const {projectId,weldId}=row;
    const key = ['inspection',projectId,weldId];
    await this.cache.cancelQueries({queryKey:key});
    this.cache.setQueryData(key,saved);
    for(const queryKey of [['weld',projectId,weldId],['weld-attachments',projectId,weldId],
        ['inspection-history',projectId,weldId],['work-queue']]) {
      void this.cache.invalidateQueries({queryKey});
    }
    void invalidateProjectWorkflow(this.cache,projectId);
    this.publish({status:'complete'});
  }
  private async send(start: PendingInspection) {
    let row = start;
    const {projectId,weldId}=start;
    const mark = async (state: PendingInspection['state']) => {
      await changeOutbox({...row,state},row.stamp);
      this.changed();
    };
    try {
      if (row.uploading) {await mark('uncertain');return;}
      const live = await getSafeWeldInspection(projectId,weldId);
      if (!this.current()) return;
      if (!revisionMatches(row,live)) {
        if (sameResult(row,live)) await this.success(row,live);
        else await mark('conflict');
        return;
      }
      for (const proof of start.files) {
        if (!await this.confirmedOwner()) {this.publish({status:'account'});return;}
        // Claim the upload before sending bytes. A lost response must never duplicate a photograph.
        row=await changeOutbox({...row,uploading:proof.id},row.stamp);
        if (!this.current()) return;
        const ids=uploadedAttachmentIds(await uploadWeldEvidence(projectId,weldId,proof.file));
        if (!ids.length) {await mark('uncertain');return;}
        row=await changeOutbox(applyEvidence(row,proof.id,ids),row.stamp);
      }
      if (!allEvidenceLinked(row)) {await mark('review');return;}
      if (!await this.confirmedOwner()) {this.publish({status:'account'});return;}
      // expected_revision is the original pre-disconnect revision, even if a colleague just saved.
      const saved=await saveSafeWeldInspection(projectId,weldId,row.input);
      await this.success(row,saved);
    } catch(error) {
      if (row.uploading) {await mark('uncertain');return;}
      if (error instanceof ApiError && error.status===409) {await mark('conflict');return;}
      if (disconnected(error) || !navigator.onLine || (error instanceof ApiError && (error.status>=500 || error.status===429))) {
        this.publish({status:'waiting'});return;
      }
      await mark('review');
    }
  }
  sync = async () => {
    if (this.running || !this.current() || !navigator.onLine || !this.view.entries.some(r=>r.state==='pending')) return;
    this.running=true;
    this.publish({syncing:true,status:'idle'});
    try {
      const deliver=async()=>{
        if (!await this.confirmedOwner()) {this.publish({status:'account'});return;}
        const queued=await readOutbox(this.view.owner);
        for (const row of queued) {
          if (!this.current() || !navigator.onLine || this.view.status==='waiting' || this.view.status==='account') break;
          if(row.state==='pending') await this.send(row);
        }
      };
      if (navigator.locks?.request) await navigator.locks.request('wip-sync-'+this.view.owner,deliver);
      else await deliver();
    } catch (e) {
      this.publish({status:e instanceof ApiError && [401,403].includes(e.status)?'account':'waiting'});
    } finally {
      try {await this.refresh();} catch {this.publish({status:'unavailable'});}
      this.running=false;
      this.publish({syncing:false});
    }
  };
}
