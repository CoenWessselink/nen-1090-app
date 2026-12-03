import { t, useLanguage } from '@/i18n';
import { Link, useLocation } from 'react-router-dom';
export function NotFoundPage() {
  useLanguage();
  const location = useLocation();
  const platform = location.pathname.startsWith('/superadmin');
  return (
    <section className="wi-panel wi-empty-page">
      <span className="wi-eyebrow">{t("Pagina niet gevonden")}</span>
      <h1>{t("Deze pagina is niet beschikbaar")}</h1>
      <p>{t("De link kan verouderd zijn. Ga terug naar het overzicht en open het onderdeel opnieuw.")}</p>
      <Link
        className="btn btn-primary"
        to={platform ? '/superadmin' : '/dashboard'}
      >{t("Naar het overzicht")}</Link>
    </section>
  );
}
