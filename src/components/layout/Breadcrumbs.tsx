import { ChevronRight } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
const names: Record<string, string> = {
  dashboard: 'Overzicht',
  projecten: 'Projecten',
  rapportage: 'Rapportages',
  'settings-v2': 'Instellingen',
  instellingen: 'Instellingen',
  billing: 'Abonnement',
  superadmin: 'Platform',
  klanten: 'Klanten',
  invoices: 'Facturatie',
  'control-center': 'Systeem',
  'commercial-governance': 'Klanten',
  overzicht: 'Overzicht',
  bewerken: 'Wijzigen',
  nieuw: 'Toevoegen',
  lassen: 'Lassen',
  inspectie: 'Inspectie',
  documenten: 'Documenten',
  viewer: 'Document',
  'pdf-viewer': 'Rapport',
  'ce-v2': 'Dossier',
  'ce-report': 'Rapport',
  historie: 'Historie',
  assemblies: 'Onderdelen',
  templates: 'Inspectietemplates',
  normeringen: 'Normen',
  help: 'Help',
};
export function Breadcrumbs() {
  const { pathname } = useLocation();
  const project = pathname.match(/^\/projecten\/([^/]+)(?:\/(.*))?$/);
  const customer = pathname.match(/^\/superadmin\/tenant\/([^/]+)\/profile/);
  let crumbs: { label: string; to?: string }[];
  if (customer)
    crumbs = [
      { label: 'Klanten', to: '/superadmin/klanten' },
      { label: 'Klantdossier' },
    ];
  else if (project && project[1] !== 'nieuw') {
    const tail = project[2]?.split('/').filter(Boolean) || [];
    crumbs = [
      { label: 'Projecten', to: '/projecten' },
      { label: 'Project', to: '/projecten/' + project[1] + '/overzicht' },
      { label: names[tail[tail.length - 1] || 'overzicht'] || 'Onderdeel' },
    ];
  } else
    crumbs = pathname
      .split('/')
      .filter(Boolean)
      .filter((s) => s !== 'tenant' && s !== 'profile')
      .map((s, i, all) => ({
        label: names[s] || 'Detail',
        to:
          i < all.length - 1 ? '/' + all.slice(0, i + 1).join('/') : undefined,
      }));
  return (
    <nav className="breadcrumbs" aria-label="Je bent hier">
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
