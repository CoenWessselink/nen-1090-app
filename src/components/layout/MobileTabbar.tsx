import { t, useLanguage } from '@/i18n';
import {
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  Menu,
  Users,
} from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { Link, matchPath, useLocation } from 'react-router-dom';
import { cn } from '@/utils/cn';
import { useUiStore } from '@/app/store/ui-store';
import { useSession } from '@/app/session/SessionContext';
export function MobileTabbar() {
  useLanguage();
  const navRef = useRef<HTMLElement>(null);
  const session = useSession();
  const { pathname } = useLocation();
  const platform =
    pathname.startsWith('/superadmin') &&
    session.hasPermission('tenants.read');
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const customerDetail = /^\/superadmin\/(tenant|commercial-governance)(?:\/|$)/.test(pathname);
  useLayoutEffect(() => {
    const nav = navRef.current;
    const shell = nav?.closest<HTMLElement>('.app-shell.wi-r01');
    if (!nav || !shell) return undefined;

    // Include inherited tab padding, larger text and the device's safe area.
    // A hidden desktop navigation measures zero and restores the desktop offset.
    const updateHeight = () => {
      const height = `${Math.ceil(nav.getBoundingClientRect().height)}px`;
      if (shell.style.getPropertyValue('--wi-mobile-nav-height') !== height) {
        shell.style.setProperty('--wi-mobile-nav-height', height);
      }
    };
    updateHeight();
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(updateHeight);
    observer?.observe(nav, { box: 'border-box' });
    window.addEventListener('resize', updateHeight);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateHeight);
      shell.style.removeProperty('--wi-mobile-nav-height');
    };
  }, []);
  const items = platform
    ? [
        { to: '/superadmin/klanten', label: t("Klanten"), icon: Users },
        { to: '/superadmin/invoices', label: t("Facturatie"), icon: CreditCard },
      ]
    : [
        { to: '/dashboard', label: t("Werk"), icon: LayoutDashboard },
        { to: '/projecten', label: t("Projecten"), icon: FolderKanban },
      ];
  return (
    <nav
      ref={navRef}
      className="mobile-tabbar"
      aria-label={t("Mobiele hoofdnavigatie")}
    >
      {items.map(({ to, label, icon: Icon }) => {
        const active = Boolean(matchPath({ path: to, end: false }, pathname)) ||
          (to === '/superadmin/klanten' && customerDetail);
        return (
          <Link
            key={to}
            to={to}
            className={cn('mobile-tab', active && 'mobile-tab-active')}
            aria-current={active ? 'page' : undefined}
          >
            <Icon size={20} />
            <span>{label}</span>
          </Link>
        );
      })}
      <button
        type="button"
        className="mobile-tab"
        aria-controls="app-navigation"
        aria-expanded={sidebarOpen}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          toggleSidebar();
        }}
      >
        <Menu size={20} />
        <span>{t("Meer")}</span>
      </button>
    </nav>
  );
}
