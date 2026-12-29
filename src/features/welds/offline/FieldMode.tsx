import { useState,useEffect,useMemo,createContext,useContext,useSyncExternalStore, type PropsWithChildren } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CloudOff, Download, RefreshCw } from 'lucide-react';
import { t } from '@/i18n';
import { useAccess } from '@/hooks/useAccess';
import { getWeld, getWeldAttachments } from '@/api/welds';
import { getSafeWeldInspection } from '@/api/inspectionRuntime';
import { useWorkspaceKey } from '@/app/session/workspace';
import { attachmentRows } from '../WeldEvidencePanel';
import { weldInspectionPath } from '../weldWorklistModel';
import { inspectionItems } from '../inspectionFormModel';
import { liveTemplateSource,liveProposalTypes,type ProposalCatalogue } from '../inspectionProposals';
import { apiRequest } from '@/api/client';
import type { Weld } from '@/types/domain';
import type { PendingInspection } from './inspectionOutbox';
import { InspectionSync,initial,localIdentity } from './sync';
import './field.css';

const Context=createContext<InspectionSync | null>(null);
const none=()=>()=>{};
const empty=()=>initial;
function listen(fn:()=>void) {
  window.addEventListener('online',fn);
  window.addEventListener('offline',fn);
  return ()=>{window.removeEventListener('online',fn);window.removeEventListener('offline',fn);};
}
export function useConnection() {
  return useSyncExternalStore(listen,()=>navigator.onLine,()=>true);
}
export function useOutbox() {
  const box=useContext(Context);
  const state=useSyncExternalStore(box?.subscribe??none,box?.snapshot??empty,empty);
  return {box,...state};
}
export function FieldProvider({children}:PropsWithChildren) {
  const cache=useQueryClient();
  const workspace=useWorkspaceKey();
  const permitted=useAccess('welds.write');
  const identity=permitted ? localIdentity() : '';
  const box=useMemo(()=>identity ? new InspectionSync(cache,identity) : null,[identity,cache]);
  useEffect(()=>box?.start(),[box]);
  return <Context.Provider key={workspace} value={box}>{children}</Context.Provider>;
}

export function SyncNotice(){
  const {box,entries,syncing,status}=useOutbox();
  const online=useConnection();
  const [closed,setClosed]=useState(false);
  useEffect(()=>{
    setClosed(false);
    if(status==='complete' && !entries.length){
      const token=setTimeout(()=>setClosed(true),7500);
      return ()=>clearTimeout(token);
    }
    return undefined;
  },[status,entries.length]);
  if(!box)return null;
  if(!entries.length && online && (status!=='complete'||closed))return null;
  const attention=entries.some(e=>e.state!=='pending');
  return <div className="wi-field-notice" data-testid="inspection-sync">
    {!online ? <CloudOff size={17}/> : entries.length ? <RefreshCw size={17}/> : <CheckCircle2 size={17}/>}
    <span role="status">{!online ? t('Offline · houd de app open.') : syncing ? t('Inspecties synchroniseren…')
      : !entries.length ? t('Inspecties gesynchroniseerd.') : status==='account' ? t('Controleer je account en bedrijf voor synchronisatie.')
      : attention ? t('Controleer de lokale inspectie vóór synchronisatie.') : t('Wachten op verbinding.')}</span>
    {entries.length>0 && <details>
      <summary>{t('Op dit apparaat opgeslagen ({count})',{count:entries.length})}</summary>
      <p>{t('Deze resultaten tellen pas mee na synchronisatie. Open de app met hetzelfde account en bedrijf.')}</p>
      {entries.map(row=><Link className="wi-local-link" key={row.id} to={weldInspectionPath(row.projectId,row.weldId)}>{row.label} · {stateText(row)}</Link>)}
      {online && !syncing && entries.some(e=>e.state==='pending') && <button className="btn btn-secondary" type="button" onClick={()=>void box.sync()}>{t('Nu synchroniseren')}</button>}
    </details>}
  </div>;
}

function stateText(entry:PendingInspection){
  if(entry.state==='conflict')return t('Versie vergelijken');
  if(entry.state==='uncertain')return t('Bewijs controleren');
  if(entry.state==='review')return t('Invoer controleren');
  return t('Nog niet gesynchroniseerd');
}

export function LocalInspection({entry,onCompare,onRemove}:{entry:PendingInspection;onCompare:()=>void;onRemove:()=>void}){
  const {box,syncing}=useOutbox();
  const [discard,setDiscard]=useState(false);
  const [retry,setRetry]=useState(false);
  const online=useConnection();
  return <section className="wi-local-card">
    <strong>{entry.label} · {stateText(entry)}</strong>
    <p>{t('Deze controle staat op dit apparaat. Na verbinding controleert de app eerst de versie op de server.')}</p>
    {entry.state==='uncertain' && <p role="alert">{t('Ontvangst van het bestand is onzeker. Controleer het bewijs op de server vóór opnieuw uploaden.')}</p>}
    {entry.state==='conflict' && <p role="alert">{t('De inspectie of het sjabloon is gewijzigd. Je invoer is bewaard en er is niets overschreven.')}</p>}
    {entry.state==='review' && <p role="alert">{t('De server heeft deze controle nog niet bevestigd. Controleer je rechten en invoer.')}</p>}
    {entry.input.notes && <p>{entry.input.notes}</p>}
    <details><summary>{t('Lokale invoer bekijken')}</summary>
      {entry.input.results.map((r,i)=><p key={i}><strong>{r.label || r.code}</strong> · {r.result==='conform'?t('Conform'):r.result==='not_conform'?t('Afwijking'):r.result==='not_applicable'?t('N.v.t.'):r.result==='in_control'?t('In controle'):t('Open')} {r.measured_value} {r.comment}</p>)}
      {entry.files.map(f=><button type="button" className="btn btn-secondary" key={f.id} onClick={()=>{
        const url=URL.createObjectURL(f.file);
        const a=document.createElement('a');a.href=url;a.download=f.file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
      }}><Download size={15}/>{f.file.name}</button>)}
    </details>
    <div className="wi-actions">
      {online && ['conflict','review'].includes(entry.state) && <button className="btn btn-primary" type="button" disabled={syncing} onClick={onCompare}>{t('Versie vergelijken')}</button>}
      {online && entry.state!=='conflict' && <button className="btn btn-secondary" type="button" disabled={syncing} onClick={()=>{
        if(entry.state==='uncertain'&&!retry){setRetry(true);return;}
        if(entry.state==='pending')void box?.sync();else void box?.retry(entry);
      }}>{entry.state==='uncertain' && retry ? t('Opnieuw uploaden bevestigen') : t('Nu synchroniseren')}</button>}
      <button className="btn btn-ghost" type="button" disabled={syncing} onClick={()=>setDiscard(!discard)}>{discard?t('Annuleren'):t('Lokale kopie verwijderen')}</button>
      {discard && <button className="btn btn-secondary" type="button" disabled={syncing} onClick={onRemove}>{t('Ja, lokale invoer definitief wissen')}</button>}
    </div>
  </section>;
}

// Only the current authenticated workspace holds the prepared reading cache.
// No API response is shared with another company or available on a signed-out device.
export function PrepareInspections({projectId,rows}:{projectId:string;rows:Weld[]}){
  const cache=useQueryClient();
  const {box,entries,owner,status}=useOutbox();
  const online=useConnection();
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState('');
  const key=rows.map(w=>w.id).join('|');
  useEffect(()=>setResult(''),[key,projectId]);
  if(!box||!rows.length)return null;
  const available=(id:string)=>cache.getQueryData(['inspection',projectId,id]) && cache.getQueryData(['weld',projectId,id]);
  const pending=(id:string)=>entries.some(row=>row.weldId===id && row.projectId===projectId);
  async function prepare(){
    setBusy(true);setResult('');
    let count=0;
    try{
      const identity=localIdentity();
      const gcTime=12*60*60*1000;
      const options={gcTime,staleTime:0,retry:false as const,networkMode:'always' as const};
      await import('../WeldInspectionDetailPage');
      for(const queryKey of [['project',projectId],['project-welds',projectId]]){
        const q=cache.getQueryCache().find({queryKey,exact:true});
        if(q)q.setOptions({...q.options,gcTime});
      }
      const todo=rows.map(w=>String(w.id));
      let catalogue:Promise<ProposalCatalogue>|undefined;
      const worker=async()=>{
        while(todo.length && navigator.onLine && localIdentity()===identity){
          const id=todo.shift()!;
          try{
            const [run]=await Promise.all([
              cache.fetchQuery({...options,queryKey:['inspection',projectId,id],queryFn:()=>getSafeWeldInspection(projectId,id)}),
              cache.fetchQuery({...options,queryKey:['weld',projectId,id],queryFn:()=>getWeld(projectId,id)}),
              cache.fetchQuery({...options,queryKey:['weld-attachments',projectId,id],queryFn:async()=>attachmentRows(await getWeldAttachments(projectId,id))}),
            ]);
            const checks=inspectionItems(run);
            if(!checks.length)continue;
            const source=liveTemplateSource(run);
            if(source&&checks.some(x=>!x.input_type?.trim())){
              catalogue??=apiRequest<ProposalCatalogue>('/norms/runtime');
              await cache.fetchQuery({...options,queryKey:['inspection-proposal-types',projectId,id,run.template_id,run.template_version,source.source_hash],
                queryFn:async()=>liveProposalTypes(run,await catalogue!)});
            }
            count++;
          }catch{ /* Partial preparation must be visible to the inspector. */ }
        }
      };
      await Promise.all([worker(),worker()]);
    }finally{
      setResult(t('Offline voorbereid op deze pagina: {count} van {total}.',{count,total:rows.length}));
      setBusy(false);
    }
  }
  return <div className="wi-prepare">
    {online && <button type="button" className="btn btn-secondary" onClick={()=>void prepare().catch(()=>setResult(t('Offline voorbereiden mislukt.')))} disabled={busy||!owner}>
      <Download size={16}/> {busy?t('Voorbereiden…'):t('Offline voorbereiden')}</button>}
    <small role="status">{status==='unavailable'?t('Lokale opslag niet beschikbaar. Blijf online.'):result||t('Bereid deze pagina voor met internet en houd het tabblad open. Sla elke inspectie op.')}</small>
    {!online && <div className="wi-actions">{rows.filter(row=>available(String(row.id))&&!pending(String(row.id))).map(row=>
      <Link key={row.id} className="btn btn-secondary" to={weldInspectionPath(projectId,String(row.id))}>{row.weld_no||row.weld_number||row.id}</Link>)}</div>}
  </div>;
}
