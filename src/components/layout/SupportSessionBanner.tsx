import { t, useLanguage } from '@/i18n';
import { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import { endSupportSession } from '@/api/superadminCustomers';
import { Button } from '@/components/ui/Button';
export function SupportSessionBanner() {
  useLanguage();
  const session = useSupportSessionStore((state) => state.session);
  const clear = useSupportSessionStore((state) => state.clear);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!session) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [session]);
  useEffect(() => {
    if (!session || Date.parse(session.expires_at) > now) return;
    void queryClient.cancelQueries();
    queryClient.clear();
    clear();
    navigate(`/superadmin/tenant/${session.tenant_id}/profile?tab=support`, {
      replace: true,
    });
  }, [session, now, queryClient, clear, navigate]);
  if (!session) return null;
  const remaining = Math.max(
    0,
    Math.ceil((Date.parse(session.expires_at) - now) / 1000),
  );
  async function stop() {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    try {
      await endSupportSession(
        session.tenant_id,
        session.id,
        t("Meekijken beëindigd door beheerder"),
      );
      await queryClient.cancelQueries();
      queryClient.clear();
      clear();
      navigate(`/superadmin/tenant/${session.tenant_id}/profile?tab=support`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Stoppen is niet gelukt. Probeer opnieuw."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <aside className="wi-support-banner" aria-label={t("Meekijksessie")}>
      <Eye size={18} />
      <div>
        <strong>{t("Je kijkt mee bij ")}{session.tenant_name}</strong>
        <span>{t("Alleen lezen · ")}{Math.floor(remaining / 60)}:
          {String(remaining % 60).padStart(2, '0')}{t(" resterend")}</span>
        <small>{t("Beschikbaar: werkoverzicht, projecten en inspecties.")}</small>
        {error ? <p role="alert">{error}</p> : null}
      </div>
      <Button variant="secondary" disabled={busy} onClick={() => void stop()}>
        {busy ? t("Stoppen…") : t("Meekijken stoppen")}
      </Button>
    </aside>
  );
}
