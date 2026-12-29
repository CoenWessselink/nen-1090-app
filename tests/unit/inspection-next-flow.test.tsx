import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const api = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), list: vi.fn(), upload: vi.fn() }));
vi.mock('@/hooks/useAccess', () => ({ useAccess: () => true }));
vi.mock('@/api/projects', () => ({ getProject: async () => ({ id: 'p', name: 'Klantproject' }), getProjectWelds: api.list }));
vi.mock('@/api/welds', () => ({ getWeld: async () => ({ id: 'w1', weld_no: 'LAS-01' }), getWeldAttachments: async () => [], uploadWeldEvidence: api.upload }));
vi.mock('@/api/inspectionRuntime', async original => ({ ...(await original<Record<string, unknown>>()), getSafeWeldInspection: api.read, saveSafeWeldInspection: api.save }));
import { WeldInspectionDetailPage } from '@/features/welds/WeldInspectionDetailPage';
import { ApiError } from '@/api/client';
const original = {
  id: 'i', persisted: true, revision: 'r1', notes: '', sections: [{ code: 'VT', name: 'Visueel', items: [{ code: 'A', criterion_key: 'VT:A', label: 'Lasoppervlak', required: true, result: 'uninspected' }] }],
};
function mount() {
  const router = createMemoryRouter([
    { path: '/projecten/:projectId/lassen/:weldId/inspectie', element: <WeldInspectionDetailPage/> },
    { path: '/projecten/:projectId/lassen', element: <h1>Werklijst</h1> },
    { path: '/projecten/:projectId/ce-v2', element: <h1>Rapportage</h1> },
  ], { initialEntries: ['/projecten/p/lassen/w1/inspectie?list=assembly%3Da%26view%3Dtodo'] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><RouterProvider router={router}/></QueryClientProvider>);
  return router;
}
beforeEach(() => {
  api.read.mockReset().mockResolvedValue(original);
  api.save.mockReset().mockImplementation(async (_project, _weld, body) => ({ ...original, revision: 'r2', sections: [{ code: 'VT', name: 'Visueel', items: body.results }] }));
  api.list.mockReset().mockResolvedValue({ items: [{ id: 'w1', assembly_id: 'a', inspection_status: 'conform' }, { id: 'w2', assembly_id: 'a', inspection_status: 'uninspected' }] });
  api.upload.mockReset();
});
it('allows draft saves, advances only after confirmed complete save, and retains scope', async () => {
  const user = userEvent.setup(); const router = mount();
  await screen.findByRole('heading', { name: 'Lasoppervlak' });
  expect(screen.getByRole('button', { name: 'Opslaan en volgende las' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Tussentijds opslaan' }));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  expect(router.state.location.pathname).toContain('/w1/');
  expect(api.list).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Conform', exact: true }));
  let confirm: (value: unknown) => void = () => undefined;
  api.save.mockImplementationOnce(() => new Promise(resolve => { confirm = resolve; }));
  await user.click(screen.getByRole('button', { name: 'Opslaan en volgende las' }));
  expect(router.state.location.pathname).toContain('/w1/');
  expect(api.list).not.toHaveBeenCalled();
  confirm({ ...original, revision: 'r3', sections: [{ code: 'VT', items: [{ ...original.sections[0].items[0], result: 'conform' }] }] });
  await waitFor(() => expect(router.state.location.pathname).toBe('/projecten/p/lassen/w2/inspectie'));
  expect(new URLSearchParams(router.state.location.search).get('list')).toContain('assembly=a');
});
it('keeps entered evidence and the current weld after a rejected save', async () => {
  const user = userEvent.setup(); const router = mount();
  await screen.findByRole('heading', { name: 'Lasoppervlak' });
  await user.click(screen.getByRole('button', { name: 'Conform', exact: true }));
  await user.type(screen.getByLabelText('Toelichting / afwijking'), 'Mijn waarneming');
  api.save.mockRejectedValueOnce(new ApiError('Opslaan onderbroken', 503));
  await user.click(screen.getByRole('button', { name: 'Opslaan en volgende las' }));
  await screen.findByText('Opslaan onderbroken');
  expect(screen.getByLabelText('Toelichting / afwijking')).toHaveValue('Mijn waarneming');
  expect(router.state.location.pathname).toContain('/w1/');
  expect(api.list).not.toHaveBeenCalled();
});
it('uploads and selects evidence in one action and retries only failed files', async () => {
  const user = userEvent.setup(); mount();
  api.upload.mockResolvedValueOnce([[{ id: 'photo-a' }]]).mockRejectedValueOnce(new Error('Tijdelijk onderbroken')).mockResolvedValueOnce([[{ id: 'photo-b' }]]);
  await screen.findByRole('heading', { name: 'Lasoppervlak' });
  await user.upload(screen.getByLabelText('Foto bij dit controlepunt'), [new File(['a'], 'a.jpg', { type: 'image/jpeg' }), new File(['b'], 'b.jpg', { type: 'image/jpeg' })]);
  await screen.findByText('Tijdelijk onderbroken');
  expect(screen.getByRole('button', { name: 'Tussentijds opslaan' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Upload hervatten' }));
  await waitFor(() => expect(screen.getAllByText('Geüpload en geselecteerd')).toHaveLength(2));
  await user.click(screen.getByRole('button', { name: 'Tussentijds opslaan' }));
  await waitFor(() => expect(api.save).toHaveBeenCalled());
  expect(api.save.mock.calls[0][2].results[0].evidence_attachment_ids).toEqual(['photo-a', 'photo-b']);
  expect(api.upload.mock.calls.map(call => call[2].name)).toEqual(['a.jpg', 'b.jpg', 'b.jpg']);
});

it('locks result changes and repair transitions until an automatic upload is resolved', async () => {
  const user = userEvent.setup(); mount();
  let finish: (value: unknown) => void = () => undefined;
  api.upload.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await screen.findByRole('heading', { name: 'Lasoppervlak' });
  await user.upload(screen.getByLabelText('Foto bij dit controlepunt'), new File(['a'], 'held.jpg', { type: 'image/jpeg' }));
  await screen.findByText('Uploaden…');
  expect(screen.getByRole('button', { name: 'Conform', exact: true })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Herstel en historie' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Tussentijds opslaan' })).toBeDisabled();
  finish([[{ id: 'uploaded' }]]);
  await screen.findByText('Geüpload en geselecteerd');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Herstel en historie' })).toBeEnabled());
  expect(screen.getByRole('button', { name: 'Conform', exact: true })).toBeEnabled();
});
it('keeps a failed upload from enabling repair actions until the user resolves or removes it', async () => {
  const user = userEvent.setup(); mount();
  api.upload.mockRejectedValueOnce(new Error('Upload kon niet worden afgerond'));
  await screen.findByRole('heading', { name: 'Lasoppervlak' });
  await user.upload(screen.getByLabelText('Foto bij dit controlepunt'), new File(['a'], 'failed.jpg', { type: 'image/jpeg' }));
  await screen.findByText('Upload kon niet worden afgerond');
  expect(screen.getByRole('button', { name: 'Herstel en historie' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Conform', exact: true })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Uploadselectie verwijderen' }));
  expect(screen.getByRole('button', { name: 'Herstel en historie' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Conform', exact: true })).toBeEnabled();
});
it('focuses the active question and returns to the first outstanding check without losing work', async () => {
  const first = original.sections[0].items[0];
  const second = { ...first, code: 'B', criterion_key: 'VT:B', label: 'Laslengte' };
  api.read.mockResolvedValueOnce({ ...original, sections: [{ ...original.sections[0], items: [first, second] }] });
  const user = userEvent.setup();
  mount();
  await screen.findByRole('heading', { name: first.label });
  await user.click(screen.getByRole('button', { name: 'Volgende controle' }));
  await waitFor(() => expect(screen.getByRole('heading', { name: second.label })).toHaveFocus());
  await user.click(screen.getByRole('button', { name: 'Conform' }));
  await user.click(screen.getByRole('button', { name: /Naar punt 1/ }));
  await waitFor(() => expect(screen.getByRole('heading', { name: first.label })).toHaveFocus());
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  expect(api.save).not.toHaveBeenCalled();
});
