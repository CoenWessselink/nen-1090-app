import { useEffect, useRef, type PropsWithChildren } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowUpRight, Building2, CreditCard, Headphones, LayoutDashboard,
  LogOut, Settings2, ShieldCheck, SlidersHorizontal, Users,
  type LucideIcon,
} from 'lucide-react';
import { useSession } from '@/app/session/SessionContext';
import { SupportSessionBanner } from '@/components/layout/SupportSessionBanner';
import { NotificationCenter } from '@/components/notifications/NotificationCenter';
import { ToastViewport } from '@/components/notifications/ToastViewport';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import { LegalFooter } from '@/components/layout/LegalFooter';

type ManagementLink = { to: string; label: string; icon: LucideIcon; active: boolean };

export function isManagementRoute(pathname: string) {
  const path = pathname.replace(/\/+$/, '');
  return path === '/beheer' || path === '/billing' ||
    path === '/superadmin' || path.startsWith('/superadmin/');
}

export function ManagementShell({ children }: PropsWithChildren) {
  const session = useSession();
  const location = useLocation();
  const pathname = location.pathname.replace(/\/+$/, '');
  const search = location.search;
  const supporting = useSupportSessionStore((state) => Boolean(state.session));
  const nav = useRef<HTMLElement>(null);
  const platform = session.hasPermission('tenants.read') && !supporting;
  const companyAdmin = session.hasPermission('settings.write') && !supporting;
  const billing = session.hasPermission('billing.read') && !supporting;
  const platformPage = pathname.startsWith('/superadmin');
  const requestedTab = new URLSearchParams(search).get('tab') || 'overzicht';
  const tab = ['overzicht', 'bedrijfsgegevens', 'instellingen', 'gebruikers', 'support'].includes(requestedTab) ? requestedTab : 'overzicht';
  const companyLinks: ManagementLink[] = [
    { to: '/beheer', label: 'Overzicht', icon: LayoutDashboard, active: pathname === '/beheer' && tab === 'overzicht' },
    ...(companyAdmin ? [
      { to: '/beheer?tab=gebruikers', label: 'Gebruikers', icon: Users, active: pathname === '/beheer' && tab === 'gebruikers' },
    ] : []),
    ...(billing ? [
      { to: '/billing', label: 'Abonnement', icon: CreditCard, active: pathname === '/billing' },
    ] : []),
    ...(session.hasPermission('settings.read') && !supporting ? [
      { to: '/beheer?tab=bedrijfsgegevens', label: 'Bedrijfsgegevens', icon: Building2, active: pathname === '/beheer' && ['bedrijfsgegevens', 'instellingen'].includes(tab) },
    ] : []),
    { to: '/beheer?tab=support', label: 'Support', icon: Headphones, active: pathname === '/beheer' && tab === 'support' },
  ];
  const platformLinks: ManagementLink[] = [
    { to: '/superadmin', label: 'Platformbeheer', icon: ShieldCheck, active: pathname === '/superadmin' },
    { to: '/superadmin/klanten', label: 'Klanten', icon: Building2, active: /^\/superadmin\/(klanten|tenant|commercial-governance)(\/|$)/.test(pathname) },
    { to: '/superadmin/invoices', label: 'Betaalbeheer', icon: CreditCard, active: pathname.startsWith('/superadmin/invoices') },
    { to: '/superadmin/betaalinstellingen', label: 'Betaalinstellingen', icon: SlidersHorizontal, active: pathname === '/superadmin/betaalinstellingen' },
    { to: '/superadmin/control-center', label: 'Systeem', icon: Settings2, active: pathname === '/superadmin/control-center' },
  ];
  useEffect(() => {
    if (!window.matchMedia('(max-width: 760px)').matches) return;
    const active = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const container = nav.current;
    if (active && container) {
      // Move only the navigation rail: never jump the page or its content.
      container.scrollLeft += active.getBoundingClientRect().left - container.getBoundingClientRect().left - 18;
    }
  }, [pathname, search]);

  const renderLink = ({ to, label, icon: Icon, active }: ManagementLink) => (
    <Link key={to} to={to} className={`management-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
      <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );

  return (
    <div className="wi-management-shell wi-r01">
      <a className="skip-link" href="#app-content">Naar inhoud</a>
      <header className="management-header">
        <Link className="management-brand" to={platformPage && platform ? '/superadmin' : '/beheer'} aria-label="WeldInspectPro beheer">
          <span className="management-brand-mark" aria-hidden="true">W</span>
          <span><strong>WeldInspect<span>Pro</span></strong><small>Bedrijfsbeheer</small></span>
        </Link>
        <div className="management-account-actions">
          <span className="management-email" title={session.user?.email}>{session.user?.email}</span>
          {billing && <Link className="management-header-button management-subscription" to="/billing">Abonnement</Link>}
          <Link className="management-header-button management-app-link" to="/dashboard">Naar app <ArrowUpRight size={16} aria-hidden="true" /></Link>
          <Link className="management-header-button" to="/logout"><LogOut size={16} aria-hidden="true" /><span>Uitloggen</span></Link>
        </div>
      </header>
      <div className="management-body">
        <aside className="management-sidebar" aria-label="Beheeromgeving">
          <div className="management-context">
            <span className="management-eyebrow">{platformPage && platform ? 'Jouw platform' : 'Jouw omgeving'}</span>
            <strong>{platformPage && platform ? 'WeldInspectPro' : session.user?.tenant || 'Mijn organisatie'}</strong>
            <small>{platformPage && platform ? 'Platformbeheerder · Alle klanten' : companyAdmin ? 'Bedrijfsbeheerder' : 'Mijn account'}</small>
          </div>
          <nav ref={nav} className="management-navigation" aria-label="Beheernavigatie">
            <div className="management-nav-group">
              <span className="management-nav-label">Mijn bedrijf</span>
              {companyLinks.map(renderLink)}
            </div>
            {platform && <div className="management-nav-group management-platform-nav">
              <span className="management-nav-label">Platformbeheer</span>
              {platformLinks.map(renderLink)}
            </div>}
          </nav>
          <div className="management-sidebar-footer">
            <Link to="/dashboard"><ArrowUpRight size={17} aria-hidden="true" /> Open werkomgeving</Link>
            <span>Projecten, inspecties en rapportages</span>
          </div>
        </aside>
        <div className="management-content">
          <SupportSessionBanner />
          <main id="app-content" className="management-canvas" data-testid="app-main">
            <p className="management-eyebrow management-page-eyebrow">WeldInspectPro</p>
            {children}
            <LegalFooter />
          </main>
        </div>
      </div>
      <NotificationCenter />
      <ToastViewport />
    </div>
  );
}
