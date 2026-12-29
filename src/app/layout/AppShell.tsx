import { SyncNotice } from '@/features/welds/offline/FieldMode';
import { t, useLanguage } from '@/i18n';
import { PropsWithChildren, Suspense, useEffect, useLayoutEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from '@/components/layout/Sidebar';
import { SupportSessionBanner } from '@/components/layout/SupportSessionBanner';
import { Topbar } from '@/components/layout/Topbar';
import { MobileTabbar } from '@/components/layout/MobileTabbar';
import { NotificationCenter } from '@/components/notifications/NotificationCenter';
import { ToastViewport } from '@/components/notifications/ToastViewport';
import { useUiStore } from '@/app/store/ui-store';
import { LoadingState } from '@/components/feedback/LoadingState';
import { ManagementShell, isManagementRoute } from '@/components/layout/ManagementShell';
import { LegalFooter } from '@/components/layout/LegalFooter';
const scrollPositions = new Map<string, number>();
export function AppShell({ children }: PropsWithChildren) {
  useLanguage();
  const sidebarOpen = useUiStore((state) => state.sidebarOpen);
  const setSidebarOpen = useUiStore((state) => state.setSidebarOpen);
  const location = useLocation();
  const route = location.pathname + location.search;
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [setSidebarOpen]);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() =>
      window.scrollTo({
        top: scrollPositions.get(route) || 0,
        behavior: 'instant',
      }),
    );
    const remember = () => scrollPositions.set(route, window.scrollY);
    window.addEventListener('scroll', remember, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', remember);
    };
  }, [route]);
  if (isManagementRoute(location.pathname)) {
    return <ManagementShell>
      {children ?? <Suspense fallback={<LoadingState label={t("Gegevens laden…")} />}><Outlet /></Suspense>}
    </ManagementShell>;
  }
  return (
    <div className="app-shell wi-r01">
      <a className="skip-link" href="#app-content">{t("Naar inhoud")}</a>
      <Sidebar mobileOpen={sidebarOpen} />
      <div className="shell-main">
        <Topbar />
        <SupportSessionBanner />
        <main id="app-content" className="page-canvas" data-testid="app-main">
          <SyncNotice />
          {children ?? (
            <Suspense fallback={<LoadingState label={t("Gegevens laden…")} />}>
              <Outlet />
            </Suspense>
          )}
          <LegalFooter />
        </main>
        <MobileTabbar />
      </div>
      <NotificationCenter />
      <ToastViewport />
    </div>
  );
}
