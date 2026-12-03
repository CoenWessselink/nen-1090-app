import { t, useLanguage } from '@/i18n';
import { ChevronRight } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
const names: Record<string, string> = {
  get dashboard() { return t("Overzicht"); },
  get projecten() { return t("Projecten"); },
  get rapportage() { return t("Rapportarchief"); },
  get 'settings-v2'() { return t("Instellingen"); },
  get instellingen() { return t("Instellingen"); },
  get billing() { return t("Abonnement"); },
  get superadmin() { return t("Platform"); },
  get klanten() { return t("Klanten"); },
  get invoices() { return t("Facturatie"); },
  get 'control-center'() { return t("Systeem"); },
  get 'commercial-governance'() { return t("Klanten"); },
  get overzicht() { return t("Overzicht"); },
  get bewerken() { return t("Wijzigen"); },
  get nieuw() { return t("Toevoegen"); },
  get lassen() { return t("Lassen"); },
  get inspectie() { return t("Inspectie"); },
  get documenten() { return t("Documenten"); },
  get viewer() { return t("Document"); },
  get 'pdf-viewer'() { return t("Rapport"); },
  get 'ce-v2'() { return t("Rapportage"); },
  get 'ce-report'() { return t("Rapport"); },
  get historie() { return t("Historie"); },
  get assemblies() { return t("Onderdelen"); },
  get templates() { return t("Inspectietemplates"); },
  get normeringen() { return t("Normen"); },
  get help() { return t("Help"); },
};
export function Breadcrumbs() {
  useLanguage();
  const { pathname } = useLocation();
  const project = pathname.match(/^\/projecten\/([^/]+)(?:\/(.*))?$/);
  const customer = pathname.match(/^\/superadmin\/tenant\/([^/]+)\/profile/);
  let crumbs: { label: string; to?: string }[];
  if (customer)
    crumbs = [
      { label: t("Klanten"), to: '/superadmin/klanten' },
      { label: t("Klantdossier") },
    ];
  else if (project && project[1] !== 'nieuw') {
    const tail = project[2]?.split('/').filter(Boolean) || [];
    crumbs = [
      { label: t("Projecten"), to: '/projecten' },
      { label: t("Project"), to: '/projecten/' + project[1] + '/overzicht' },
      { label: names[tail[tail.length - 1] || 'overzicht'] || t("Onderdeel") },
    ];
  } else
    crumbs = pathname
      .split('/')
      .filter(Boolean)
      .filter((s) => s !== 'tenant' && s !== 'profile')
      .map((s, i, all) => ({
        label: names[s] || t("Detail"),
        to:
          i < all.length - 1 ? '/' + all.slice(0, i + 1).join('/') : undefined,
      }));
  return (
    <nav className="breadcrumbs" aria-label={t("Je bent hier")}>
      {crumbs.map((crumb, index) => (
        <span className="breadcrumb-item" key={crumb.label + index}>
          {index ? <ChevronRight size={13} aria-hidden="true" /> : null}
          {crumb.to ? (
            <Link to={crumb.to}>{crumb.label}</Link>
          ) : (
            <span aria-current="page">{crumb.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
