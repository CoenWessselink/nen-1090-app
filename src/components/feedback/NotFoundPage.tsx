import { Link, useLocation } from 'react-router-dom';
export function NotFoundPage() {
  const location = useLocation();
  const platform = location.pathname.startsWith('/superadmin');
  return (
    <section className="wi-panel wi-empty-page">
      <span className="wi-eyebrow">Pagina niet gevonden</span>
      <h1>Deze pagina is niet beschikbaar</h1>
      <p>
        De link kan verouderd zijn. Ga terug naar het overzicht en open het
        onderdeel opnieuw.
      </p>
      <Link
        className="btn btn-primary"
        to={platform ? '/superadmin' : '/dashboard'}
      >
        Naar het overzicht
      </Link>
    </section>
  );
}
