import { t, useLanguage, LanguageSelect } from '@/i18n';
import { Bell, Menu, Search, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useUiStore } from '@/app/store/ui-store';
import { Input } from '@/components/ui/Input';
import { useSession } from '@/app/session/SessionContext';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { SearchResultsPopover } from '@/components/search/SearchResultsPopover';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
export function Topbar() {
  useLanguage();
  const {
    globalSearch,
    sidebarOpen,
    setGlobalSearch,
    toggleSidebar,
    toggleNotificationCenter,
    notifications,
  } = useUiStore();
  const session = useSession();
  const supportId = useSupportSessionStore((state) => state.session?.id);
  const location = useLocation();
  const platform =
    location.pathname.startsWith('/superadmin') &&
    session.hasPermission('tenants.read');
  const search = useRef<HTMLInputElement>(null);
  const unreadCount = notifications.filter((item) => !item.read).length;
  useEffect(() => {
    setGlobalSearch('');
  }, [location.pathname, supportId, setGlobalSearch]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        search.current?.focus();
        search.current?.select();
      }
      if (event.key === 'Escape') setGlobalSearch('');
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [setGlobalSearch]);
  const name = session.user?.name || session.user?.email || t("Account");
  return (
    <header className="topbar-shell">
      <div className="topbar topbar-main">
        <button
          type="button"
          className="icon-button mobile-only"
          aria-controls="app-navigation"
          aria-expanded={sidebarOpen}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            toggleSidebar();
          }}
          aria-label={t("Navigatie openen")}
        >
          <Menu size={20} />
        </button>
        <div className="topbar-context">
          <Breadcrumbs />
        </div>
        {!supportId ? (
          <div className="search-shell search-shell-with-results">
            <Search size={16} aria-hidden="true" />
            <Input
              ref={search}
              value={globalSearch}
              onChange={(event) => setGlobalSearch(event.target.value)}
              placeholder={platform ? t("Zoek klanten…") : t("Zoeken…")}
              aria-label={
                platform
                  ? t("Zoek klanten")
                  : t("Zoek projecten, lassen en documenten")
              }
              autoComplete="off"
            />
            {globalSearch ? (
              <button
                className="icon-button"
                type="button"
                onClick={() => { setGlobalSearch(''); search.current?.focus(); }}
                aria-label={t("Zoekopdracht wissen")}
              >
                <X size={14} />
              </button>
            ) : (
              <kbd aria-hidden="true">{navigator.platform.startsWith('Mac') ? '⌘ K' : 'Ctrl K'}</kbd>
            )}
            <SearchResultsPopover />
          </div>
        ) : null}
        <div className="topbar-actions">
          <LanguageSelect />
          <button
            type="button"
            className="icon-button has-badge"
            aria-label={
              t("Meldingen") +
              (unreadCount ? ', ' + unreadCount + t(" ongelezen") : '')
            }
            onClick={toggleNotificationCenter}
          >
            <Bell size={19} />
            {unreadCount ? (
              <span className="icon-badge">{unreadCount}</span>
            ) : null}
          </button>
          <span className="wi-avatar" title={name} aria-label={name}>
            {name.slice(0, 2).toUpperCase()}
          </span>
        </div>
      </div>
    </header>
  );
}
