import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { useUiStore } from '@/app/store/ui-store';

const sidebarRender = vi.hoisted(() => vi.fn());
vi.mock('@/components/layout/Sidebar', () => ({ Sidebar: ({ mobileOpen }: { mobileOpen: boolean }) => { sidebarRender(mobileOpen); return <div>{String(mobileOpen)}</div>; } }));
vi.mock('@/components/layout/Topbar', () => ({ Topbar: () => null }));
vi.mock('@/components/layout/SupportSessionBanner', () => ({ SupportSessionBanner: () => null }));
vi.mock('@/components/layout/MobileTabbar', () => ({ MobileTabbar: () => null }));
vi.mock('@/components/notifications/NotificationCenter', () => ({ NotificationCenter: () => null }));
vi.mock('@/components/notifications/ToastViewport', () => ({ ToastViewport: () => null }));
import { AppShell } from '@/app/layout/AppShell';

it('does not re-render the complete application shell for each search character or toast, but still opens navigation', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  useUiStore.setState({ sidebarOpen: false, globalSearch: '', toasts: [], notifications: [] });
  render(<MemoryRouter><AppShell><p>Projectinhoud</p></AppShell></MemoryRouter>);
  sidebarRender.mockClear();
  for (const prefix of ['s', 'st', 'sta', 'staa', 'staal']) {
    act(() => useUiStore.getState().setGlobalSearch(prefix));
  }
  act(() => useUiStore.getState().pushNotification({ title: 'Opgeslagen' }));
  expect(sidebarRender).not.toHaveBeenCalled();
  act(() => useUiStore.getState().setSidebarOpen(true));
  expect(sidebarRender).toHaveBeenCalledExactlyOnceWith(true);
});
