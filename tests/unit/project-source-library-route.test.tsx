import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProjectSourceLinksModal } from '@/features/ce-dossier/ProjectSourceLinksModal';
import { InstellingenPage } from '@/features/instellingen/InstellingenPage';
import { setLanguage } from '@/i18n/language';
import { t } from '@/i18n';

vi.mock('@/hooks/useAccess', () => ({ useAccess: () => true }));
vi.mock('@/api/projectSources', () => ({ getAvailableProjectSources: async () => [], getProjectSources: async () => [], linkProjectSource: vi.fn(), unlinkProjectSource: vi.fn() }));
vi.mock('@/app/session/SessionContext', () => ({ useSession: () => ({ user: { name: 'Test' }, role: 'tenant_admin' }) }));
vi.mock('@/hooks/useSettings', () => {
  const data = () => ({ data: { items: [] }, isLoading: false, isError: false, refetch: vi.fn() });
  return { useWps: data, useMaterials: data, useWelders: data, useWeldCoordinators: data };
});
vi.mock('@/features/instellingen/components/MasterDataManager', () => ({ MasterDataManager: ({ type }: { type: string }) => <output data-testid="selected-library">{type}</output> }));
vi.mock('@/features/instellingen/components/CompanySettingsCard', () => ({ CompanySettingsCard: () => null }));
vi.mock('@/features/instellingen/components/InspectionTemplatesManager', () => ({ InspectionTemplatesManager: () => null }));
vi.mock('@/features/mobile/MobilePageScaffold', () => ({ MobilePageScaffold: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
const clients: QueryClient[] = [];
function Destination() {
  const location = useLocation();
  return <><output data-testid="destination">{location.pathname + location.search}</output><InstellingenPage /></>;
}
afterEach(() => { cleanup(); clients.splice(0).forEach(client => client.clear()); setLanguage('nl', false); });

describe('project modal library navigation', () => {
  for (const language of ['nl', 'de', 'en'] as const) {
    it.each(['wps', 'materials', 'welders'] as const)(`opens the actual %s settings section while retaining ${language}`, async kind => {
      setLanguage(language, false); window.history.replaceState({}, '', `/projecten/p/ce-v2?lang=${language}`);
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client);
      render(<MemoryRouter initialEntries={[`/projecten/p/ce-v2?lang=${language}`]}><QueryClientProvider client={client}><Routes>
        <Route path="/projecten/:id/ce-v2" element={<ProjectSourceLinksModal projectId="p" projectName="Testproject" kind={kind} onClose={vi.fn()} />} />
        <Route path="/settings-v2" element={<Destination />} />
      </Routes></QueryClientProvider></MemoryRouter>);
      const link = await screen.findByRole('link', { name: t('Bibliotheek beheren') });
      expect(link).toHaveAttribute('href', `/settings-v2?section=${kind}&lang=${language}`);
      await userEvent.setup().click(link);
      expect(await screen.findByTestId('selected-library')).toHaveTextContent(kind);
      expect(screen.getByTestId('destination')).toHaveTextContent(`/settings-v2?section=${kind}&lang=${language}`);
      const navigation = screen.getByRole('navigation', { name: t('Stamgegevens') });
      const active = within(navigation).getAllByRole('link').find(item => item.getAttribute('aria-current') === 'page');
      expect(active).toHaveTextContent(t({ wps: 'WPS / WPQR', materials: 'Materialen', welders: 'Lassers' }[kind]));
    });
  }
});
