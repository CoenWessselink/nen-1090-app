import { t, useLanguage } from '@/i18n';
import { Navigate, useLocation } from 'react-router-dom';
import { useSession } from '@/app/session/SessionContext';

export default function RequireAuth({ children }: { children: JSX.Element }) {
  useLanguage();
  const session = useSession();
  const location = useLocation();

  if (session.isBootstrapping) {
    return <div data-testid="auth-loading">{t("Loading...")}</div>;
  }

  if (!session.isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}
