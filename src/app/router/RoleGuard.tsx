import { t, useLanguage } from '@/i18n';
import { PropsWithChildren } from 'react';
import { Link } from 'react-router-dom';
import {
  useSession,
  type AccessPermission,
} from '@/app/session/SessionContext';
import type { Role } from '@/types/domain';
export function RoleGuard({
  allow,
  permission,
  children,
  fallbackPath = '/dashboard',
}: PropsWithChildren<{
  allow?: Array<Role | string>;
  permission?: AccessPermission;
  fallbackPath?: string;
}>) {
  useLanguage();
  const session = useSession();
  if (
    session.isBootstrapping ||
    session.sessionError ||
    !session.isAuthenticated
  )
    return null;
  const roleAllowed = !allow || !allow.length || session.hasRole(allow);
  const permissionAllowed = !permission || session.hasPermission(permission);
  if (!roleAllowed || !permissionAllowed)
    return (
      <section className="wi-panel wi-empty-page" role="alert">
        <span className="wi-eyebrow">{t("Geen toegang")}</span>
        <h1>{t("Je hebt geen toegang tot dit onderdeel")}</h1>
        <p>{t("Vraag je beheerder om je rechten te controleren als je deze pagina nodig hebt.")}</p>
        <Link className="btn btn-primary" to={fallbackPath}>{t("Terug naar het overzicht")}</Link>
      </section>
    );
  return <>{children}</>;
}
