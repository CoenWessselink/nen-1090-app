import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Navigate, useParams } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { z } from 'zod';
import { t, useLanguage } from '@/i18n';
import client, { ApiError } from '@/api/client';
import { useSession } from '@/app/session/SessionContext';
import { InlineMessage } from '@/components/feedback/InlineMessage';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/overlays/Modal';
import { companyRoleLabel, getCompanyMembers } from '@/features/management/companyManagementApi';
import { MobilePageScaffold } from './MobilePageScaffold';
import './projectInvitation.css';

const uuid = z.string().uuid();
const receipt = z.object({ status: z.literal('accepted_by_provider'), expires_at: z.string().datetime({offset:true}) });
const resolved = z.object({ project_id: uuid });

export function ProjectInvitationPage() {
  useLanguage();
  const { invitationId } = useParams();
  const { user } = useSession();
  const valid = uuid.safeParse(invitationId).success;
  const invitation = useQuery({
    queryKey: ['project-invitation', user?.tenantId, user?.email, invitationId],
    queryFn: async () => resolved.parse(await client.get('/project-invitations/' + invitationId, {cache:'no-store'})),
    enabled: valid,
    gcTime: 0,
    retry: false,
  });
  if (invitation.data && !invitation.isFetching && !invitation.isError)
    return <Navigate replace to={'/projecten/' + invitation.data.project_id + '/overzicht'} />;
  return (
    <MobilePageScaffold title={t("Projectuitnodiging")} backTo="/projecten">
      {valid && invitation.isPending ? (
        <InlineMessage>{t("Uitnodiging controleren…")}</InlineMessage>
      ) : (
        <>
          <InlineMessage tone="warning">{t("De uitnodiging is niet beschikbaar. Controleer je account en bedrijf of vraag een nieuwe uitnodiging.")}</InlineMessage>
          {valid && <Button variant="secondary" onClick={() => void invitation.refetch()}>{t("Opnieuw proberen")}</Button>}
        </>
      )}
    </MobilePageScaffold>
  );
}

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 429) return t("Er is al een uitnodiging aangevraagd. Wacht een minuut voordat je opnieuw verstuurt.");
    if (error.status === 403 || error.status === 423) return t("Uitnodigen is niet toegestaan voor dit account of bedrijf.");
    if (error.status === 404) return t("Het project, het lid of de uitnodigingsfunctie is niet beschikbaar.");
  }
  return t("Verzending niet bevestigd. Controleer de ontvangst voordat je opnieuw verstuurt.");
}

type InvitationTarget = { projectId: string; title: string };

export function ProjectInvitationButton(target: InvitationTarget) {
  // Draft and demonstration records without a persisted project ID have no invitation endpoint.
  return uuid.safeParse(target.projectId).success ? <MemberInvitationButton {...target} /> : null;
}

function MemberInvitationButton({projectId, title}: InvitationTarget) {
  useLanguage();
  const session = useSession();
  const [open, setOpen] = useState(false);
  if (!session.hasPermission('settings.write') || !session.hasPermission('projects.write') ||
      session.isImpersonating || !session.user) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Mail size={16} aria-hidden="true" />{t("Collega uitnodigen")}
      </Button>
      {open && <InvitationForm key={projectId} projectId={projectId} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}

function InvitationForm({projectId, title, onClose}: {projectId: string; title: string; onClose: () => void}) {
  const language = useLanguage();
  const { user } = useSession();
  const [memberId, setMemberId] = useState('');
  const [message, setMessage] = useState('');
  const team = useQuery({
    queryKey: ['project-invitation-members', user?.tenantId, user?.email],
    queryFn: getCompanyMembers,
    retry: false,
    gcTime: 0,
  });
  const members = (team.data || []).filter(member => member.status === 'active' &&
    member.email.trim().toLowerCase() !== user?.email.trim().toLowerCase());
  const selected = members.find(member => member.tenant_user_id === memberId);
  const send = useMutation({
    mutationFn: async () => receipt.parse(await client.post('/projects/' + projectId + '/invitations',
      {membership_id: memberId, message: message.trim()}, {timeoutMs: 30000})),
    retry: false,
  });
  const close = () => { if (!send.isPending) onClose(); };
  return (
    <Modal open onClose={close} title={t("Projectuitnodiging")}>
      <form className="wi-project-invite" onSubmit={(event) => {
        event.preventDefault();
        if (selected && !send.isPending && !send.isSuccess && !team.isError) send.mutate();
      }}>
        <strong>{title}</strong>
        {send.isSuccess ? (
          <InlineMessage tone="success">{t("De maildienst heeft de uitnodiging geaccepteerd. De link is geldig tot {value0}.",
            {value0: new Date(send.data.expires_at).toLocaleString(language)})}</InlineMessage>
        ) : team.isPending ? <InlineMessage>{t("Leden ophalen…")}</InlineMessage>
          : team.isError ? <InlineMessage tone="error">{t("De gebruikersgegevens zijn onvolledig. Probeer opnieuw.")}</InlineMessage>
          : members.length === 0 ? <InlineMessage>{t("Er zijn geen andere actieve bedrijfsleden beschikbaar.")}</InlineMessage>
          : <>
            <p>{t("De link opent dit project na inloggen en is zeven dagen geldig. De bestaande rechten blijven gelijk.")}</p>
            <label>{t("Actief bedrijfslid")}
              <select required disabled={send.isPending} value={memberId} aria-describedby={selected ? 'wi-invitation-recipient' : undefined} onChange={event => {
                setMemberId(event.target.value);
                send.reset();
              }}>
                <option value="">{t("Kies een collega")}</option>
                {members.map(member => <option key={member.tenant_user_id} value={member.tenant_user_id}>
                  {[member.name, member.email].filter(Boolean).join(' · ')}
                </option>)}
              </select>
            </label>
            {selected && (
              <p id="wi-invitation-recipient" aria-live="polite">
                <strong>{selected.name || selected.email}</strong> · {companyRoleLabel(selected.role)}
                {selected.name && <span>{selected.email}</span>}
              </p>
            )}
            <label>{t("Persoonlijke toelichting (optioneel)")}
              <textarea rows={3} maxLength={500} disabled={send.isPending} value={message} onChange={e => setMessage(e.target.value)} />
            </label>
            {send.isError && <InlineMessage tone="error">{errorMessage(send.error)}</InlineMessage>}
          </>}
        <div className="wi-actions">
          <Button type="button" variant="secondary" onClick={close} disabled={send.isPending}>
            {send.isSuccess ? t("Sluiten") : t("Annuleren")}
          </Button>
          {team.isError && <Button type="button" onClick={() => void team.refetch()}>{t("Opnieuw proberen")}</Button>}
          {!send.isSuccess && !team.isError && members.length > 0 &&
            <Button type="submit" disabled={!selected || send.isPending}>
              {send.isPending ? t("Versturen…") : t("Uitnodiging versturen")}
            </Button>}
        </div>
      </form>
    </Modal>
  );
}
