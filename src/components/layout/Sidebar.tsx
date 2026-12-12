import { t, useLanguage } from '@/i18n';
import {
  ArrowLeftRight,
  Building2,
  CircleHelp,
  CreditCard,
  FileCheck2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '@/utils/cn';
import { useSession } from '@/app/session/SessionContext';
import { useUiStore } from '@/app/store/ui-store';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
const platformRoles = [
  'SUPERADMIN',
  'SUPER_ADMIN',
  'PLATFORM_ADMIN',
  'PLATFORMADMIN',
  'platform_admin',
  'superadmin',
];
const workItems = [
  { path: '/dashboard', get label() { return t("Overzicht"); }, icon: LayoutDashboard, end: true },
  { path: '/projecten', get label() { return t("Projecten"); }, icon: FolderKanban, end: false },
  { path: '/rapportage', get label() { return t("Rapportarchief"); }, icon: FileCheck2, end: false },
  { path: '/settings-v2', get label() { return t("Instellingen"); }, icon: Settings, end: false },
];
const platformItems = [
  { path: '/superadmin', get label() { return t("Overzicht"); }, icon: LayoutDashboard, end: true },
  { path: '/superadmin/klanten', get label() { return t("Klanten"); }, icon: Users, end: false },
  {
    path: '/superadmin/invoices',
    get label() { return t("Facturatie"); },
    icon: CreditCard,
    end: false,
  },
  {
    path: '/superadmin/control-center',
    get label() { return t("Systeem"); },
    icon: Settings,
    end: false,
  },
];
export function Sidebar({ mobileOpen }: { mobileOpen: boolean }) {
  useLanguage();
  const sidebarRef = useRef<HTMLElement>(null);
  const [mobile, setMobile] = useState(() =>
    window.matchMedia('(max-width: 1023px)').matches,
  );
  const session = useSession();
  const supporting = useSupportSessionStore((state) => Boolean(state.session));
  const { pathname } = useLocation();
  const setSidebarOpen = useUiStore((state) => state.setSidebarOpen);
  const close = () => setSidebarOpen(false);
  const canManagePlatform = session.hasRole(platformRoles);
  const platform = pathname.startsWith('/superadmin') && canManagePlatform;
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1023px)');
    const update = () => {
      setMobile(media.matches);
      if (!media.matches) {
        if (useUiStore.getState().sidebarOpen) {
          sidebarRef.current?.querySelector<HTMLElement>('.sidebar-brand')?.focus({ preventScroll: true });
        }
        setSidebarOpen(false);
      } else if (
        !useUiStore.getState().sidebarOpen &&
        // Hiding the desktop link may already have returned focus to body.
        (sidebarRef.current?.contains(document.activeElement) ||
          document.activeElement === document.body)
      ) {
        document.querySelector<HTMLElement>('.topbar [aria-controls="app-navigation"]')?.focus({ preventScroll: true });
      }
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [setSidebarOpen]);
  useEffect(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar || !mobile || !mobileOpen) return undefined;
    const opener = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const content = sidebar.closest('.app-shell')?.querySelector<HTMLElement>('.shell-main');
    const previousInert = content?.inert ?? false;
    const previousOverflow = document.body.style.overflow;
    if (content) content.inert = true;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => {
      sidebar.querySelector<HTMLElement>('.sidebar-close')?.focus({ preventScroll: true });
    });
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setSidebarOpen(false);
      } else if (event.key === 'Tab') {
        const controls = Array.from(sidebar.querySelectorAll<HTMLElement>('a[href],button:not(:disabled)'));
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', keydown, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', keydown, true);
      if (content) content.inert = previousInert;
      document.body.style.overflow = previousOverflow;
      // The mobile opener is hidden on desktop; keep focus in the visible sidebar.
      if (window.matchMedia('(max-width: 1023px)').matches && opener?.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [mobile, mobileOpen, setSidebarOpen]);
  return (
    <>
      <button
        className={cn(
          'sidebar-backdrop',
          mobileOpen && 'sidebar-backdrop-open',
        )}
        onClick={close}
        tabIndex={mobileOpen ? 0 : -1}
        aria-label={t("Navigatie sluiten")}
        aria-hidden={!mobileOpen}
      />
      <aside
        ref={sidebarRef}
        id="app-navigation"
        className={cn('sidebar', mobileOpen && 'sidebar-mobile-open')}
        role={mobile && mobileOpen ? 'dialog' : undefined}
        aria-modal={mobile && mobileOpen ? true : undefined}
        aria-label={platform ? t("Platformnavigatie") : t("Werkomgeving")}
      >
        <NavLink
          to={platform ? '/superadmin' : '/dashboard'}
          className="sidebar-brand"
          onClick={close}
        >
          <img src="/weldinspect-logo.svg" alt="WeldInspectPro" width="172" height="40" />
        </NavLink>
        <button
          className="sidebar-close mobile-only"
          onClick={close}
          aria-label={t("Menu sluiten")}
        >
          <X size={20} />
        </button>
        <p className="sidebar-section-label">
          {platform ? t("Platform") : t("Werkomgeving")}
        </p>
        <nav className="sidebar-nav" aria-label={platform ? t("Platformnavigatie") : t("Werkomgeving")}>
          {(platform && canManagePlatform
            ? platformItems
            : workItems.filter(
                (item) =>
                  !supporting ||
                  ['/dashboard', '/projecten'].includes(item.path),
              )
          ).map(({ path, label, icon: Icon, end }) => (
            <NavLink
              key={path}
              to={path}
              end={end}
              onClick={close}
              className={({ isActive }) =>
                cn(
                  'sidebar-link',
                  (isActive ||
                    (path === '/superadmin/klanten' &&
                      /\/superadmin\/(tenant|commercial-governance)/.test(
                        pathname,
                      )) ||
                    (path === '/settings-v2' &&
                      (/^\/instellingen/.test(pathname) ||
                        pathname === '/billing'))) &&
                    'sidebar-link-active',
                )
              }
            >
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          {!supporting && (
            <NavLink className="sidebar-secondary-link" to="/beheer" title={t("Bedrijfsbeheer")} onClick={close}>
              <Building2 size={17} /><span>{t(" Bedrijfsbeheer")}</span></NavLink>
          )}
          {canManagePlatform ? (
            <NavLink
              className="sidebar-secondary-link"
              to={platform ? '/dashboard' : '/superadmin'}
              title={platform ? t("Naar werkruimte") : t("Platformbeheer")}
              onClick={close}
            >
              <ArrowLeftRight size={17} />
              <span>{platform ? t("Naar werkruimte") : t("Platformbeheer")}</span>
            </NavLink>
          ) : (
            <NavLink
              className="sidebar-secondary-link"
              to="/help" title={t("Help & ondersteuning")}
              onClick={close}
            >
              <CircleHelp size={17} /><span>{t("Help & ondersteuning")}</span></NavLink>
          )}
          <div className="sidebar-account">
            <Building2 size={17} />
            <span>
              <strong>
                {platform
                  ? t("Platformbeheer")
                  : session.user?.tenantDisplayName || session.user?.tenant || t("Mijn organisatie")}
              </strong>
              <small>
                {session.user?.name || session.user?.email || t("Mijn account")}
              </small>
            </span>
          </div>
          <NavLink
            className="sidebar-secondary-link sidebar-logout"
            to="/logout"
            onClick={close}
          >
            <LogOut size={15} />{t("Uitloggen")}</NavLink>
        </div>
      </aside>
    </>
  );
}
