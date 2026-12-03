import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const api = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), selection: vi.fn(), project: vi.fn(), readSelection: vi.fn() }));
vi.mock('@/hooks/useAccess', () => ({ useAccess: () => true }));
vi.mock('@/api/projects', () => ({ createProject: api.create, updateProject: api.update, getProject: api.project }));
vi.mock('@/api/norms', () => ({
  getProjectNormSelection: api.readSelection,
  getNormSystems: async () => [{ id: 'eu', code: 'EU', name: 'EU' }],
  getNormProfiles: async () => [{ id: 'profile', code: 'PROFILE', name: 'Chosen profile', exc_class: 'EXC3' }],
  setProjectNormSelection: api.selection,
}));
vi.mock('@/hooks/useSettings', () => {
  const empty = () => ({ data: { items: [] }, refetch: vi.fn() });
  return { useInspectionTemplates: empty, useMaterials: empty, useWelders: empty, useWps: empty, useWeldCoordinators: empty };
});
import { MobileProjectCreatePage } from '@/features/mobile/MobileProjectCreatePage';
function mount(entry = '/projecten/nieuw') {
  const router = createMemoryRouter([
    { path: '/projecten/nieuw', element: <MobileProjectCreatePage /> },
    { path: '/projecten/:projectId/bewerken', element: <MobileProjectCreatePage /> },
    { path: '/projecten/:projectId/lassen', element: <h1>Werklijst geladen</h1> },
    { path: '/projecten', element: <h1>Projecten geladen</h1> },
  ], { initialEntries: [entry] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return { router, user: userEvent.setup() };
}
beforeEach(() => {
  Object.values(api).forEach(fn => fn.mockReset());
  api.readSelection.mockResolvedValue(null);
});
it('finishes a failed norm selection on the already created project without creating another project', async () => {
  api.create.mockResolvedValue({ id: 'created' });
  api.update.mockResolvedValue({ id: 'created' });
  api.selection.mockRejectedValueOnce(new Error('Normkoppeling tijdelijk niet beschikbaar')).mockResolvedValueOnce({});
  const { user, router } = mount();
  await user.type(screen.getByLabelText('Projectnummer'), 'P-123');
  await user.type(screen.getByLabelText('Projectnaam'), 'Klantproject');
  await user.type(screen.getByLabelText('Opdrachtgever'), 'Klant BV');
  await user.click(screen.getByRole('button', { name: 'Verder naar uitgangspunten' }));
  expect(api.create).not.toHaveBeenCalled();
  expect(screen.queryByRole('heading', { name: 'Controleer je project' })).not.toBeInTheDocument();
  await screen.findByRole('option', { name: 'PROFILE · Chosen profile' });
  await user.selectOptions(screen.getByLabelText('Normprofiel'), 'profile');
  await user.click(screen.getByRole('button', { name: 'Opslaan en naar lassen' }));
  await screen.findByText('Normkoppeling tijdelijk niet beschikbaar');
  expect(api.create).toHaveBeenCalledTimes(1);
  expect(api.create.mock.calls[0][1]).toEqual(expect.any(String));
  expect(router.state.location.pathname).toBe('/projecten/nieuw');
  await user.click(screen.getByRole('button', { name: 'Opslaan afronden' }));
  await screen.findByRole('heading', { name: 'Werklijst geladen' });
  expect(api.create).toHaveBeenCalledTimes(1);
  expect(api.update).toHaveBeenCalledWith('created', expect.objectContaining({ name: 'Klantproject', status: 'concept', execution_class: 'EXC3' }));
  expect(api.selection.mock.calls.map(([id]) => id)).toEqual(['created', 'created']);
});
it('opens the requested edit stage and retains historical project status and source selections', async () => {
  api.project.mockResolvedValue({ id: 'p', projectnummer: 'P-123', name: 'Klantproject', client_name: 'Klant BV', execution_class: 'EXC2', status: 'active', coordinator_id: 'coordinator', coordinator_name: 'Behouden naam', default_wps_id: 'existing-wps' });
  api.readSelection.mockResolvedValue({ norm_system_id: 'eu', norm_profile_id: 'profile', iso5817_level: 'B' });
  api.update.mockResolvedValue({ id: 'p' });
  api.selection.mockResolvedValue({});
  const { user } = mount('/projecten/p/bewerken?step=uitgangspunten');
  await screen.findByLabelText('Normprofiel');
  await waitFor(() => expect(screen.getByLabelText('Normprofiel')).toHaveValue('profile'));
  expect(screen.getByLabelText('Standaard WPS')).toHaveValue('existing-wps');
  await user.click(screen.getByRole('button', { name: 'Opslaan en naar lassen' }));
  await screen.findByRole('heading', { name: 'Werklijst geladen' });
  expect(api.create).not.toHaveBeenCalled();
  expect(api.update).toHaveBeenCalledWith('p', expect.objectContaining({ status: 'active', coordinator_name: 'Behouden naam', default_wps_id: 'existing-wps', iso5817_level: 'B' }));
});
it('retains entered project data when leaving is cancelled', async () => {
  const { user } = mount();
  await user.type(screen.getByLabelText('Projectnaam'), 'Mijn invoer');
  await user.click(screen.getByRole('button', { name: 'Annuleren', exact: true }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('Niet-opgeslagen projectgegevens')).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: 'Annuleren', exact: true }));
  expect(screen.getByLabelText('Projectnaam')).toHaveValue('Mijn invoer');
  expect(api.create).not.toHaveBeenCalled();
});
