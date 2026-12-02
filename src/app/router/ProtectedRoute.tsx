import { PropsWithChildren } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSession } from '@/app/session/SessionContext';

export function ProtectedRoute({ children }: PropsWithChildren) {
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
        <h1>WeldInspect Pro</h1>
        <p>Sessie controleren…</p>
      </main>
    );
  }
  if (session.sessionError) {
    return (
      <main className="session-status" role="alert">
        <h1>Sessie tijdelijk niet beschikbaar</h1>
        <p>{session.sessionError}</p>
        <button type="button" onClick={() => window.location.reload()}>
          Opnieuw proberen
        </button>
      </main>
    );
  }
  if (!session.isAuthenticated) {
    const from = `${location.pathname}${location.search}${location.hash}`;
    return (
      <Navigate
        to="/login"
        replace
        state={{ from, reason: 'Log in om verder te werken in het platform.' }}
      />
    );
  }
  return <>{children}</>;
}
