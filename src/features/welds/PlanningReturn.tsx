import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiRequest } from '@/api/client';
import { useLanguage } from '@/i18n';

// Never take an arbitrary return URL from the link. No project data, user,
// notes, credentials or evidence leave this tab. The indication is advisory.
const destinations = {
  cop: 'https://planning-cop.pages.dev',
  stage: 'https://r05-staging.planning-cop.pages.dev',
  nl: 'https://app.cws-planning.nl',
  com: 'https://app.cws-planning.com',
} as const;
const labels = {
  nl: ['Terug naar Planning met inspectiestatus', 'Alleen de opgeslagen status wordt teruggegeven. De planning blijft ongewijzigd.', 'Status niet beschikbaar. Controleer de inspectie en je toegang.'],
  en: ['Return to Planning with inspection status', 'Only the saved status will be returned. The schedule remains unchanged.', 'Status unavailable. Check the inspection and your access.'],
  de: ['Mit Prüfstatus zurück zu Planning', 'Nur der gespeicherte Status wird übertragen. Der Plan bleibt unverändert.', 'Status nicht verfügbar. Prüfung und Berechtigung kontrollieren.'],
};
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function result(data: Record<string, unknown>, projectId: string, weldId: string) {
  if (data.project_id !== projectId.toLowerCase() || data.weld_id !== weldId.toLowerCase()) return null;
  if (data.persisted === false) return 'pending';
  if (data.persisted !== true || typeof data.revision !== 'string' || !data.revision) return null;
  if (data.overall_status === 'defect') return 'defect';
  if (data.review_required !== false) return 'review';
  if (data.overall_status === 'conform') return 'conform';
  if (data.overall_status === 'gerepareerd') return 'repaired';
  return 'pending';
}

type SaveNotice = { projectId: string; weldId: string; revision: string; hash: string };
export function PlanningReturn({projectId, weldId, disabled, saved, canRequest = false}: {
  saved?: SaveNotice | null; canRequest?: boolean;
  projectId: string; weldId: string; disabled: boolean;
}) {
  const {hash} = useLocation();
  const language = useLanguage();
  const [send, help, unavailable] = labels[language];
  const afterSave = {
    nl: 'Na Opslaan automatisch met de status terug naar Planning (eenmalig, niet bij Volgende)',
    en: 'Return the status to Planning automatically after Save (once, except when continuing to the next weld)',
    de: 'Nach Speichern automatisch mit Status zu Planning zurückkehren (einmalig, außer bei Weiter)',
  }[language];
  // An opt-in applies only to a new save on this exact Planning link.
  const [choice, setChoice] = useState<{
    hash: string; projectId: string; weldId: string; previous: typeof saved;
  } | null>(null);
  const armed = choice?.hash === hash && choice.projectId === projectId && choice.weldId === weldId;
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    setFailed(false);
    setLoading(false);
    return () => { active.current?.abort(); active.current = null; };
  }, [hash, projectId, weldId, disabled]);
  const match = /^#cws-planning=(cop|stage|nl|com)\.([a-f0-9-]{36})$/.exec(hash);
  const linked = Boolean(match && uuid.test(match[2]) && uuid.test(projectId) && uuid.test(weldId));
  useEffect(() => { setChoice(null); }, [hash, projectId, weldId]);
  const target = match ? destinations[match[1] as keyof typeof destinations] : undefined;
  const ticket = match?.[2];
  const returnToPlanning = useCallback(async (expectedRevision?: string) => {
    if (!linked || !target || !ticket || disabled || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setFailed(false);
    try {
      const data = await apiRequest<Record<string, unknown>>(
        `/projects/${projectId}/welds/${weldId}/inspection`,
        {signal: controller.signal, cache: 'no-store', timeoutMs: 10000},
      );
      const status = result(data, projectId, weldId);
      if (!status || (expectedRevision && data.revision !== expectedRevision)) throw new Error();
      const challenge = [ticket, projectId.toLowerCase(), weldId.toLowerCase()].join('/');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(challenge));
      const channel = [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join('');
      if (!controller.signal.aborted && window.location.hash === hash) {
        window.location.replace(target + '/js/core/weld-return.html#' + channel + '.' + status);
      }
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setLoading(false);
      }
    }
  }, [linked, target, ticket, disabled, projectId, weldId, hash]);
  useEffect(() => {
    if (!armed || !saved || saved === choice.previous || disabled || !canRequest) return;
    setChoice(null);
    if (saved.hash === hash && saved.projectId === projectId && saved.weldId === weldId && saved.revision)
      void returnToPlanning(saved.revision);
  }, [armed, choice, saved, disabled, canRequest, hash, projectId, weldId, returnToPlanning]);
  if (!linked) return null;
  return <div className="wi-actions">
    <button className="btn btn-secondary" type="button" disabled={disabled || loading}
      onClick={() => void returnToPlanning()}>{send}</button>
    {(canRequest || armed) && <label>
      <input type="checkbox" checked={armed} disabled={!canRequest || loading}
        onChange={event => setChoice(event.currentTarget.checked
          ? {hash, projectId, weldId, previous: saved} : null)} />
      {afterSave}
    </label>}
    <small role="status">{failed ? unavailable : help}</small>
  </div>;
}
