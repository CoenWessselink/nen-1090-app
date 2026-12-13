import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { t, getLocale } from '@/i18n';
import { sharedProject, type ProjectInvitation, type Summary } from '@/api/projectInvitations';
import { Button } from '@/components/ui/Button';

function delivery(status: ProjectInvitation['mail_status']) {
  switch (status) {
    case 'sent': return t("E-mail verzonden");
    case 'failed': return t("Verzending mislukt");
    case 'queued':
    case 'sending': return t("Verzending in behandeling");
    case 'cancelled':
    case 'not_requested': return t("Geen e-mail verzonden");
    default: return t("Bezorgstatus onbekend");
  }
}

function projectStatus(status: string) {
  switch (status) {
    case 'concept': return t("Concept");
    case 'in_controle': return t("In controle");
    case 'niet_conform': return t("Niet conform");
    case 'conform': return t("Conform");
    default: return status || t("Onbekend");
  }
}

function SharedProject({item, scope}: {item: ProjectInvitation; scope: string}) {
  const read = useQuery({
    queryKey: ['shared-project', scope, item.id],
    queryFn: ({signal}) => sharedProject(item.id, signal),
    retry: false,
    gcTime: 0,
    refetchInterval: 15000,
  });
  const project = read.data?.project;
  if (read.isPending) return <p role="status">{t("Laden…")}</p>;
  if (read.isError || !project || read.data?.item?.id !== item.id || read.data.item.status !== 'accepted'
      || read.data.item.role !== 'viewer' || project.id !== item.project_id) {
    return <p role="alert">{t("De projectkaart is niet meer beschikbaar.")}</p>;
  }
  return <ProjectSummary project={project} />;
}

export function ProjectSummary({project}: {project: Summary}) {
  return <dl className="wi-shared-project" aria-label={t("Projectkaart")}>
    <dt>{t("Status")}</dt><dd>{projectStatus(project.status)}</dd>
    <dt>{t("Uitvoeringsklasse")}</dt><dd>{project.execution_class || '—'}</dd>
    <dt>{t("Aanvaardingsklasse")}</dt><dd>{project.acceptance_class || '—'}</dd>
    <dt>{t("Lassen")}</dt><dd>{project.weld_count}</dd>
    <dt>{t("Inspecties")}</dt><dd>{project.inspection_count}</dd>
  </dl>;
}

type Props = {
  item: ProjectInvitation;
  scope: string;
  sending: boolean;
  onConfirm: (item: ProjectInvitation) => void;
};

export function ProjectInvitationCard({item, scope, sending, onConfirm}: Props) {
  const [open, setOpen] = useState(false);
  const statuses = {
    pending: t("In afwachting"), accepted: t("Geaccepteerd"), expired: t("Verlopen"),
    revoked: t("Ingetrokken"), inactive: t("Niet actief"),
  };
  const date = new Date(item.expires_at);
  const active = item.status === 'accepted' || item.status === 'pending';
  return <article className="wi-external-project-card">
    <h3>{item.project_code} · {item.project_name}</h3>
    <p>{sending ? item.email : item.organization}</p>
    {item.guest && <p>{t("Tijdelijke gasttoegang")}</p>}
    <p>{statuses[item.status]}{sending && <> · {delivery(item.mail_status)}</>}</p>
    {active && Number.isFinite(date.getTime()) && <p>{t("Geldig tot {date}", {date: date.toLocaleString(getLocale())})}</p>}
    {sending && active && <Button variant="secondary" onClick={() => onConfirm(item)}>
      {t("Uitnodiging intrekken")}
    </Button>}
    {!sending && item.status === 'pending' && <Button onClick={() => onConfirm(item)}>
      {t("Uitnodiging accepteren")}
    </Button>}
    {!sending && item.status === 'accepted' && <>
      <Button variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t("Projectkaart sluiten") : t("Projectkaart openen")}
      </Button>
      {open && <SharedProject item={item} scope={scope} />}
    </>}
  </article>;
}
