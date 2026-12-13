import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { getLocale, t, useLanguage } from '@/i18n';
import { readGuestCard, type GuestCard } from '@/api/projectInvitations';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ProjectSummary } from './ProjectInvitationCard';
import './project-invitations.css';

export function GuestProjectPage() {
  const { invitationId } = useParams();
  if (!invitationId || !/^[0-9a-f-]{36}$/i.test(invitationId)) {
    return <p role="alert">{t("De projectkaart is niet meer beschikbaar.")}</p>;
  }
  return <GuestSession key={invitationId} id={invitationId} />;
}

function GuestSession({id}: {id: string}) {
  useLanguage();
  const [card, setCard] = useState<GuestCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [code, setCode] = useState('');
  // No query cache, URL, storage or account session may retain a guest proof.
  const session = useRef('');
  const pending = useRef<AbortController | null>(null);

  const close = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
    session.current = '';
    setCard(null);
    setCode('');
    setBusy(false);
  }, []);

  const load = useCallback(async (proof: string, opening: boolean) => {
    if (!proof || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setError(false);
    if (opening) setBusy(true);
    try {
      const result = await readGuestCard(id, proof, controller.signal);
      if (controller.signal.aborted) return;
      const {item, project} = result;
      if (item.id !== id || !item.guest || item.role !== 'viewer' || item.status !== 'accepted'
          || item.project_id !== project.id || !(Date.parse(item.expires_at) > Date.now())
          || (opening && !result.session)) throw new Error();
      if (opening) session.current = result.session!;
      setCard({item, project});
    } catch {
      if (!controller.signal.aborted) {
        close();
        setError(true);
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, [id, close]);

  const expires = card?.item.expires_at;
  useEffect(() => {
    const hide = () => close();
    window.addEventListener('pagehide', hide);
    return () => {
      window.removeEventListener('pagehide', hide);
      pending.current?.abort();
      session.current = '';
    };
  }, [close]);

  useEffect(() => {
    if (!expires) return undefined;
    const refresh = () => {
      if (Date.now() >= Date.parse(expires)) close();
      else if (!document.hidden) void load(session.current, false);
    };
    const interval = window.setInterval(refresh, 12000);
    const timeout = window.setTimeout(close, Math.max(0, Date.parse(expires) - Date.now()));
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [expires, load, close]);

  function open(event: FormEvent) {
    event.preventDefault();
    if (busy || !/^\d{10}$/.test(code)) return;
    void load(code, true);
    setCode('');
  }

  return <main className="wi-external-project-card wi-guest-card">
    <h1>{t("Tijdelijke gasttoegang")}</h1>
    {card ? <>
      <h2>{card.project.code} · {card.project.name}</h2>
      <p>{card.item.organization}</p>
      <p>{t("Geldig tot {date}", {date: new Date(card.item.expires_at).toLocaleString(getLocale())})}</p>
      <ProjectSummary project={card.project} />
      <Button onClick={close}>{t("Projectkaart sluiten")}</Button>
    </> : <form onSubmit={open}>
      <p>{t("Je kunt de projectkaart één keer openen, maximaal 15 minuten. Sluiten of herladen beëindigt de inzage.")}</p>
      <label className="wi-field">{t("Tiencijferige code uit de e-mail")}
        <Input value={code} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={10}
          required disabled={busy} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} />
      </label>
      {error && <p role="alert">{t("Controleer de code. De uitnodiging kan ook verlopen, ingetrokken of al gebruikt zijn.")}</p>}
      <Button type="submit" disabled={busy || code.length !== 10}>{t("Projectkaart openen")}</Button>
    </form>}
  </main>;
}
