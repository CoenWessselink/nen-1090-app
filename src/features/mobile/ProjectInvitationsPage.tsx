import { useState, useRef, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { t, useLanguage } from '@/i18n';
import { ApiError } from '@/api/client';
import { getProject } from '@/api/projects';
import { invitations, invite, updateInvitation, type ProjectInvitation } from '@/api/projectInvitations';
import { useSession } from '@/app/session/SessionContext';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/confirm-dialog/ConfirmDialog';
import { MobilePageScaffold } from './MobilePageScaffold';
import { useSupportReadScope } from './WorkflowUI';
import { projectCode, projectTitle } from './mobile-utils';
import { ProjectInvitationCard } from './ProjectInvitationCard';
import './project-invitations.css';

export function ProjectInvitationsPage() {
  useLanguage();
  const { projectId } = useParams();
  const session = useSession();
  const support = useSupportReadScope();
  const user = session.user;
  const allowed = projectId ? session.hasPermission('projects.invite') : session.hasPermission('projects.read');
  if (!allowed || support || session.hasPermission('tenants.read') || session.isImpersonating || !user?.tenantId || !user.email) {
    return <p role="alert">{t("Je kunt deze uitnodigingen hier niet bekijken.")}</p>;
  }
  const scope = JSON.stringify([user.tenantId, user.email, projectId]);
  return <InvitationList key={scope} scope={scope} projectId={projectId}
    company={user.tenantDisplayName || user.tenant || ''} />;
}

function InvitationList({scope, projectId, company}: {scope:string; projectId?:string; company:string}) {
  const [search] = useSearchParams();
  const selected = projectId ? null : search.get('invitation');
  const [email, setEmail] = useState('');
  const [guest, setGuest] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<string | null>(null);
  const [target, setTarget] = useState<ProjectInvitation | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const sending = Boolean(projectId);
  const project = useQuery({queryKey:['invitation-project', scope], enabled:sending,
    queryFn: () => getProject(projectId!), retry:false, gcTime:0});
  const list = useQuery({
    queryKey: ['project-invitations', scope], queryFn: ({signal}) => invitations(projectId, signal),
    retry: false, gcTime: 0,
    refetchInterval: query => query.state.data?.items.some(i =>
      i.mail_status === 'queued' || i.mail_status === 'sending') ? 5000 : false,
  });
  const items = (list.data?.items || []).filter(i => !selected || i.id === selected);
  const ready = list.isSuccess && (!sending || project.isSuccess);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!projectId || !ready || !email.trim() || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      // Retry the same delivery request if its response was lost.
      request.current ??= crypto.randomUUID();
      await invite(projectId, email.trim(), request.current, message.trim(), guest && list.data?.guest_enabled === true);
      request.current = null;
      setEmail('');
      setMessage('');
      setGuest(false);
      setNotice(t("Uitnodiging aangemaakt. Controleer hieronder de bezorgstatus."));
    } catch (e) {
      setError(e instanceof ApiError && e.status === 429
        ? t("Te veel uitnodigingen. Probeer het over een uur opnieuw.")
        : guest && e instanceof ApiError && e.status === 409
        ? t("Gastuitnodiging niet beschikbaar. Controleer eerdere uitnodigingen en of de ontvanger al een account heeft.")
        : e instanceof ApiError && e.status === 409
        ? t("Uitnodiging bestaat al of is gewijzigd. Vernieuw het overzicht.")
        : t("Wijziging niet bevestigd. Controleer de actuele uitnodigingen en probeer opnieuw."));
    } finally {
      await list.refetch();
      setBusy(false);
    }
  }

  async function confirm() {
    if (!target) return;
    setNotice('');
    setError('');
    try {
      await updateInvitation(target.id, sending ? 'revoke' : 'accept');
      setNotice(sending ? t("Uitnodiging ingetrokken.") : t("Uitnodiging geaccepteerd."));
    } catch {
      setError(t("Wijziging niet bevestigd. Controleer de actuele uitnodigingen en probeer opnieuw."));
    } finally {
      await list.refetch();
      setTarget(null);
    }
  }

  return <MobilePageScaffold title={sending ? t("Projectkaart extern delen") : t("Projectuitnodigingen")}
    backTo={projectId ? '/projecten/' + encodeURIComponent(projectId) + '/overzicht' : '/projecten'}
    subtitle={t("Je werkt namens {company}.", {company})}
    rightSlot={<Button variant="secondary" disabled={list.isFetching} onClick={() => {
      if (projectId) void project.refetch();
      void list.refetch();
    }}>{t("Vernieuwen")}</Button>}>
    {projectId && ready && project.data && <form className="wi-external-project-card" onSubmit={submit}>
      <h2>{projectCode(project.data)} · {projectTitle(project.data)}</h2>
      {list.data?.guest_enabled === true && <label>
        <input type="checkbox" checked={guest} disabled={busy} onChange={event => {
          setGuest(event.target.checked);
          request.current = null;
          setError('');
          setNotice('');
        }} /> {t("Gratis gast zonder account uitnodigen")}
      </label>}
      {guest && list.data?.guest_enabled === true
        ? <p>{t("De gast krijgt een eenmalige e-mailcode die 24 uur geldig is. Alleen de projectkaart is maximaal 15 minuten zichtbaar.")}</p>
        : <>
          <p>{t("De ontvanger ziet alleen de projectkaart, zonder documenten of bewerkrechten. De uitnodiging is zeven dagen geldig.")}</p>
          <p>{t("De ontvanger heeft een eigen account bij een actieve organisatie nodig. Een geldige gratis proefperiode volstaat.")}</p>
        </>}
      <label className="wi-field">{t("E-mailadres van de ontvanger")}
        <Input type="email" autoComplete="off" maxLength={254} required disabled={busy}
          value={email} onChange={event => {
            setEmail(event.target.value);
            request.current = null;
            setError('');
            setNotice('');
          }} />
      </label>
      <label className="wi-field">{t("Persoonlijke toelichting (optioneel)")}
        <textarea rows={3} maxLength={500} disabled={busy} value={message}
          onChange={event => {
            setMessage(event.target.value);
            request.current = null;
            setError('');
            setNotice('');
          }} />
      </label>
      <Button type="submit" disabled={busy || !email.trim()}>{t("Uitnodigen")}</Button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {list.isError || project.isError ? <p role="alert">{t("Projectuitnodigingen konden niet worden geladen.")}</p>
      : !ready ? <p role="status">{t("Uitnodigingen laden…")}</p>
      : items.length ? items.map(item => <ProjectInvitationCard key={item.id} scope={scope}
          item={item} sending={sending} onConfirm={setTarget} />)
      : <p>{selected ? t("Deze uitnodiging is niet beschikbaar voor je huidige account en organisatie.") : t("Geen projectuitnodigingen.")}</p>}
    {selected && <Link to="/projecten/uitnodigingen">{t("Alle projectuitnodigingen")}</Link>}
    {target && <ConfirmDialog open danger={sending}
      title={sending ? t("Uitnodiging intrekken") : t("Uitnodiging accepteren")}
      description={sending
        ? t("Toegang voor {email} tot {project} intrekken?", {email: target.email || '', project: target.project_name})
        : t("Accepteer de projectkaart van {sender} namens {company}. Je kunt deze keuze later niet zelf aanpassen.",
            {sender: target.organization, company})}
      onClose={() => setTarget(null)} onConfirm={confirm} />}
  </MobilePageScaffold>;
}
