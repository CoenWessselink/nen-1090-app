import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { ApiError } from '@/api/client';
import { getBillingNotices, retryBillingNotice, type BillingNotice, type BillingNotices, type BillingNoticeStatus } from '@/api/billingNotices';
import { useSession } from '@/app/session/SessionContext';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Notice, State, date } from '@/features/superadmin/customers/customer-ui';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';

const pageSize = 10;
const statuses: Record<BillingNoticeStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'In wachtrij', tone: 'neutral' },
  sending: { label: 'Verzending bezig', tone: 'info' },
  provider_accepted: { label: 'Door Resend geaccepteerd', tone: 'success' },
  failed: { label: 'Verzending mislukt', tone: 'danger' },
  unknown: { label: 'Uitkomst onbekend', tone: 'warning' },
};
const blockReasons: Record<string, string> = {
  already_accepted: 'Resend heeft dit bericht al geaccepteerd. Opnieuw versturen is geblokkeerd.',
  provider_accepted: 'Resend heeft dit bericht al geaccepteerd. Opnieuw versturen is geblokkeerd.',
  in_progress: 'Er loopt al een verzendpoging. Haal de status later opnieuw op.',
  idempotency_window_expired: 'De termijn voor veilig herhalen is verstreken. Controleer de oorspronkelijke uitkomst bij Resend.',
  notice_period_unavailable: 'De aangekondigde afschrijfdatum ligt te dichtbij. Controleer de betaalplanning voordat u verdergaat.',
  invalid_record: 'De vastgelegde bestelgegevens zijn onvolledig of ongeldig. Controleer de bestelling.',
};

function retryBlock(notice: BillingNotice): string | null {
  if (notice.status === 'provider_accepted') return blockReasons.already_accepted;
  if (!notice.recipient_email?.trim()) return 'De ontvanger ontbreekt. Controleer de bestelling voordat u verdergaat.';
  if (!notice.first_charge_date || !notice.legal_version?.trim()) return blockReasons.invalid_record;
  if (!notice.retry_allowed) return blockReasons[notice.retry_block_reason || ''] || 'Herhalen is voor deze bevestiging niet beschikbaar. Controleer de verzendstatus.';
  return null;
}

function sameNotice(left: BillingNotice | undefined, right: BillingNotice) {
  return Boolean(left && JSON.stringify(left) === JSON.stringify(right));
}

function retryError(error: unknown): string {
  if (error instanceof ApiError && error.status === 409) {
    const body = error.details as { detail?: { reason?: unknown }; reason?: unknown } | undefined;
    const reason = body?.detail?.reason ?? body?.reason;
    return `Herhalen is geweigerd. ${typeof reason === 'string' && blockReasons[reason] ? blockReasons[reason] : 'De verzendstatus is gewijzigd. Controleer de actuele gegevens.'}`;
  }
  if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return error.message;
  return 'De verzenduitkomst kon niet worden bevestigd. Een eerdere poging kan al door Resend zijn geaccepteerd. Controleer eerst de actuele status; er wordt niet automatisch opnieuw verstuurd.';
}

export default function BillingNoticesPanel() {
  const session = useSession();
  const supporting = useSupportSessionStore((state) => Boolean(state.session));
  if (!session.user || !session.hasPermission('tenants.read') || session.isImpersonating || supporting) return null;
  return <BillingNoticesContent key={session.user.email} />;
}

function BillingNoticesContent() {
  const session = useSession();
  const client = useQueryClient();
  const headingId = useId();
  const [status, setStatus] = useState<BillingNoticeStatus | ''>('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<BillingNotice | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const queryKey = ['platform-billing-notices', session.user?.email, status, page];
  const notices = useQuery({
    queryKey,
    queryFn: ({ signal }) => getBillingNotices({ status: status || undefined, limit: pageSize, offset: page * pageSize }, signal),
    staleTime: 15_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const current = notices.data?.items.find((item) => item.checkout_id === selected?.checkout_id);
  const changed = selected ? !sameNotice(current, selected) : false;
  const validReason = reason.trim().length >= 3 && reason.trim().length <= 500;
  const canSubmit = Boolean(selected && !changed && !retryBlock(selected) && validReason && !busy && !notices.isFetching && !notices.error);

  function clearSelection() {
    setSelected(null);
    setReason('');
  }

  function select(notice: BillingNotice) {
    if (submitting.current || notices.isFetching || retryBlock(notice)) return;
    setError(null);
    setMessage(null);
    setSelected(notice);
    setReason('');
  }

  async function refresh() {
    if (submitting.current) return;
    clearSelection();
    setError(null);
    setMessage(null);
    await notices.refetch();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !selected || !canSubmit || useSupportSessionStore.getState().session) return;
    const latest = client.getQueryData<BillingNotices>(queryKey)?.items.find((item) => item.checkout_id === selected.checkout_id);
    if (!sameNotice(latest, selected)) {
      setError('De bestelgegevens of verzendstatus zijn gewijzigd. Controleer de gegevens en bevestig opnieuw.');
      clearSelection();
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await retryBillingNotice(selected.checkout_id, reason.trim());
      if (mounted.current) setMessage(`Herhaalverzoek verwerkt. Status: ${statuses[result.notification.status].label.toLowerCase()}. Acceptatie door Resend is geen bewijs van bezorging in de inbox.`);
    } catch (failure) {
      if (mounted.current) setError(retryError(failure));
    } finally {
      if (mounted.current && !useSupportSessionStore.getState().session) {
        clearSelection();
        // A timeout may happen after provider acceptance. Always fetch a fresh
        // server decision before offering another explicit retry.
        await notices.refetch();
      }
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return <section className="wi-panel management-section" aria-labelledby={headingId}>
    <div className="management-card-header">
      <h2 id={headingId}>Bestelbevestigingen</h2>
      <p>Verzendstatus van de bevestiging met bestelgegevens, voorwaarden en betaalplanning.</p>
    </div>
    <p className="customer-subtle">Een bericht dat Resend heeft geaccepteerd, is nog geen bewezen inboxbezorging. Een herhaalverzoek kan een echte e-mail versturen naar de vastgelegde ontvanger.</p>
    <div className="customer-toolbar">
      <label className="wi-field">Verzendstatus
        <select value={status} disabled={busy} onChange={(event) => {
          clearSelection();
          setStatus(event.target.value as BillingNoticeStatus | '');
          setPage(0);
          setError(null);
          setMessage(null);
        }}>
          <option value="">Alle statussen</option>
          {Object.entries(statuses).map(([value, item]) => <option value={value} key={value}>{item.label}</option>)}
        </select>
      </label>
      <Button type="button" variant="secondary" disabled={busy || notices.isFetching} onClick={() => void refresh()}>
        <RefreshCw size={16} aria-hidden="true" /> {notices.isFetching ? 'Status ophalen…' : 'Status opnieuw ophalen'}
      </Button>
    </div>
    <Notice error={error} message={message} />
    {selected && !notices.error && <form className="customer-alert" aria-label="Herhalen van bestelbevestiging bevestigen" onSubmit={(event) => void submit(event)}>
      <h3>Verzending herhalen bevestigen</h3>
      <p>Controleer de ontvanger en bestelling. De oorspronkelijke bevestiging en betaalplanning worden opnieuw aangeboden aan Resend.</p>
      <dl className="management-status-list">
        <div><dt>Bedrijf</dt><dd>{selected.company_name || 'Niet vastgelegd'}</dd></div>
        <div><dt>Ontvanger</dt><dd>{selected.recipient_email}</dd></div>
        <div><dt>Bestelreferentie</dt><dd>{selected.checkout_id}</dd></div>
        <div><dt>Eerste aangekondigde afschrijving</dt><dd>{date(selected.first_charge_date)}</dd></div>
      </dl>
      {changed && <p role="alert">De bestelgegevens of verzendstatus zijn gewijzigd. Annuleer deze bevestiging en controleer de actuele gegevens.</p>}
      <label className="wi-field">Reden voor herhalen
        <textarea className="input" value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={500} required rows={3} disabled={busy || changed} autoFocus placeholder="Waarom moet deze bestelbevestiging opnieuw worden aangeboden?" />
      </label>
      <div className="customer-actions">
        <Button type="button" variant="secondary" disabled={busy} onClick={clearSelection}>Annuleren</Button>
        <Button type="submit" disabled={!canSubmit}>{busy ? 'Herhaalverzoek verwerken…' : 'Bevestigen en verzending herhalen'}</Button>
      </div>
    </form>}
    <State loading={notices.isPending} error={notices.error} onRetry={() => void refresh()}>
      {notices.data?.items.length === 0 && <p className="customer-list-empty">{status ? 'Geen bestelbevestigingen met deze status.' : page ? 'Geen verdere bestelbevestigingen.' : 'Er staan nog geen bestelbevestigingen in het verzendoverzicht.'}</p>}
      {notices.data?.items.map((item) => <article className="management-section" key={item.checkout_id} aria-label={`Bestelbevestiging ${item.company_name || item.checkout_id}`}>
        <div className="customer-kv"><Badge tone={statuses[item.status].tone}>{statuses[item.status].label}</Badge><span className="customer-subtle">{date(item.created_at, true)}</span></div>
        <dl className="management-status-list">
          <div><dt>Bedrijf</dt><dd>{item.company_name || 'Niet vastgelegd'}</dd></div>
          <div><dt>Ontvanger</dt><dd>{item.recipient_email || 'Controleren: ontvanger ontbreekt'}</dd></div>
          <div><dt>Bestelreferentie</dt><dd>{item.checkout_id}</dd></div>
          <div><dt>Eerste aangekondigde afschrijving</dt><dd>{item.first_charge_date ? date(item.first_charge_date) : 'Controleren: datum ontbreekt'}</dd></div>
          <div><dt>Voorwaardenversie</dt><dd>{item.legal_version || 'Controleren: versie ontbreekt'}</dd></div>
          <div><dt>Verzendpogingen</dt><dd>{item.attempts} verwerkingen · {item.provider_attempts} aanvragen bij Resend</dd></div>
          {item.last_attempt_at && <div><dt>Laatste poging</dt><dd>{date(item.last_attempt_at, true)}</dd></div>}
          {item.provider_accepted_at && <div><dt>Geaccepteerd door Resend</dt><dd>{date(item.provider_accepted_at, true)}</dd></div>}
          {(item.error_code || item.last_failure_code) && <div><dt>Laatste fout</dt><dd>{item.error_code || item.last_failure_code}{item.last_failure_at ? ` · ${date(item.last_failure_at, true)}` : ''}</dd></div>}
        </dl>
        {item.status === 'unknown' && <p className="customer-subtle">Het is nog onbekend of Resend deze poging heeft geaccepteerd. Herhalen is alleen beschikbaar zolang de server dit veilig kan uitvoeren.</p>}
        {retryBlock(item) ? <p className="customer-subtle">{retryBlock(item)}</p> : <div className="management-settings-actions"><Button type="button" variant="secondary" disabled={busy || notices.isFetching || Boolean(selected)} onClick={() => select(item)}>Herhalen bekijken</Button></div>}
      </article>)}
    </State>
    {(page > 0 || notices.data?.items.length === pageSize) && <div className="customer-actions" aria-label="Bladeren door bestelbevestigingen">
      <Button type="button" variant="secondary" disabled={busy || notices.isFetching || page === 0} onClick={() => { clearSelection(); setPage((value) => value - 1); }}>Vorige</Button>
      <span>Pagina {page + 1}</span>
      <Button type="button" variant="secondary" disabled={busy || notices.isFetching || Boolean(notices.error) || notices.data?.items.length !== pageSize} onClick={() => { clearSelection(); setPage((value) => value + 1); }}>Volgende</Button>
    </div>}
  </section>;
}
