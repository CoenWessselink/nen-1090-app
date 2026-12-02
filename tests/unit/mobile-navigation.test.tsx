import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MobileTabbar } from '@/components/layout/MobileTabbar';
import { useUiStore } from '@/app/store/ui-store';

vi.mock('@/app/session/SessionContext', () => ({
  useSession: () => ({ hasPermission: () => true }),
}));

beforeEach(() => useUiStore.getState().setSidebarOpen(false));

it.each([
  ['/superadmin/klanten', 'Klanten'],
  ['/superadmin/tenant/customer-1/profile?tab=company', 'Klanten'],
  ['/superadmin/commercial-governance', 'Klanten'],
  ['/superadmin/invoices/invoice-1', 'Facturatie'],
  ['/projecten/project-1/documenten', 'Projecten'],
  ['/dashboard', 'Werk'],
])('marks exactly the current working area for %s', (route, label) => {
  render(<MemoryRouter initialEntries={[route]}><MobileTabbar /></MemoryRouter>);
  const nav = screen.getByRole('navigation', { name: 'Mobiele hoofdnavigatie' });
  const active = within(nav).getAllByRole('link', { current: 'page' });
  expect(active).toHaveLength(1);
  expect(active[0]).toHaveAccessibleName(label);
  expect(active[0]).toHaveClass('mobile-tab-active');
});

it('does not mark customer navigation for an unrelated platform route', () => {
  render(<MemoryRouter initialEntries={['/superadmin/control-center']}><MobileTabbar /></MemoryRouter>);
  expect(screen.queryByRole('link', { current: 'page' })).not.toBeInTheDocument();
});
