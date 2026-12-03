import { t, useLanguage, getLanguage, translateSystemMessage } from '@/i18n';
import { PropsWithChildren } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSession } from '@/app/session/SessionContext';

export function ProtectedRoute({ children }: PropsWithChildren) {
  useLanguage();
  const location = useLocation();
  const session = useSession();
  if (session.isBootstrapping) {
    return (
      <main
        className="session-status"
        role="status"
        aria-live="polite"
        data-testid="auth-loading"
      >
        <h1>{t("WeldInspect Pro")}</h1>
        <p>{t("Sessie controleren…")}</p>
      </main>
    );
  }
  if (session.sessionError) {
    return (
      <main className="session-status" role="alert">
        <h1>{t("Sessie tijdelijk niet beschikbaar")}</h1>
        <p>{translateSystemMessage(session.sessionError)}</p>
        <button type="button" onClick={() => window.location.reload()}>{t("Opnieuw proberen")}</button>
      </main>
    );
  }
  if (!session.isAuthenticated) {
    const from = `${location.pathname}${location.search}${location.hash}`;
    return (
      <Navigate
        to={'/login?' + new URLSearchParams({ next: from, lang: getLanguage() })}
        replace
        state={{ from, reason: t("Log in om verder te werken in het platform.") }}
      />
    );
  }
  return <>{children}</>;
}
