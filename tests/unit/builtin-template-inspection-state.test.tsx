import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const api = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), upload: vi.fn(), writable: true }));
vi.mock('@/hooks/useAccess', () => ({ useAccess: () => api.writable }));
vi.mock('@/api/projects', () => ({ getProject: async () => ({ id: 'p', name: 'Eigen projectnaam' }), getProjectWelds: async () => ({ items: [] }) }));
vi.mock('@/api/welds', () => ({ getWeld: async () => ({ id: 'w', weld_no: 'LAS-01' }), getWeldAttachments: async () => [], uploadWeldEvidence: api.upload }));
vi.mock('@/api/inspectionRuntime', async original => ({ ...(await original<Record<string, unknown>>()), getSafeWeldInspection: api.read, saveSafeWeldInspection: api.save }));
import { WeldInspectionDetailPage } from '@/features/welds/WeldInspectionDetailPage';
import { setLanguage } from '@/i18n/language';
import { t } from '@/i18n';
import catalog from '@/i18n/builtin-template-catalog.json';

const source = catalog.items.project_specification_checked;
const descriptor = { kind: 'builtin_en_iso_v1', template_id: 'ba046027-c975-49f5-bdb9-4390d16a9d36', template_code: 'EU_EXC2_STANDARD_WELD_V1', template_version: 1, profile_code: 'EU_EXC2_STANDARD', items: { project_specification_checked: { catalog_key: 'project_specification_checked', section_code: 'project_documentation' } } };
const rawItem = { code: source.code, criterion_key: source.code, label: source.label.nl, title: source.label.nl, help_text: source.help_text.nl, group: 'project_documentatio', section_code: 'project_documentatio', required: true, result: 'uninspected', measured_value: '2', comment: '', evidence_attachment_ids: [] as string[] };
const run = { id: 'i', template_id: 'ba046027-c975-49f5-bdb9-4390d16a9d36', template_code: '', template_name: catalog.templates.EU_EXC2_STANDARD_WELD_V1.name.nl, template_version: 1, template_presentation: descriptor, persisted: true, revision: 'revision-1', notes: 'Eigen inspectienotitie', sections: [{ code: 'project_documentatio', name: 'project_documentatio', items: [rawItem] }] };
beforeEach(() => {
  api.writable = true;
  setLanguage('nl', false);
  api.read.mockReset().mockResolvedValue(structuredClone(run));
  api.save.mockReset().mockImplementation(async (_project, _weld, body) => ({ ...run, revision: 'revision-2', sections: [{ ...run.sections[0], items: body.results }] }));
  api.upload.mockReset().mockResolvedValue([[{ id: 'photo' }]]);
});
afterEach(() => act(() => setLanguage('nl', false)));
it('switches rendered template text without refetching, resetting input or translating persisted inspection fields', async () => {
  const router = createMemoryRouter([{ path: '/projecten/:projectId/lassen/:weldId/inspectie', element: <WeldInspectionDetailPage /> }], { initialEntries: ['/projecten/p/lassen/w/inspectie'] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
  const user = userEvent.setup();
  await screen.findByRole('heading', { name: source.label.nl });
  await user.click(screen.getByRole('button', { name: 'Conform', exact: true }));
  await user.type(screen.getByLabelText('Toelichting / afwijking'), 'Eigen notitie — niet vertalen');
  const photo = new File(['fixture'], 'eigen-foto.jpg', { type: 'image/jpeg' });
  await user.upload(screen.getByLabelText('Foto bij dit controlepunt'), photo);
  await screen.findByText('Geüpload en geselecteerd');
  for (const language of ['de', 'en', 'nl'] as const) {
    act(() => setLanguage(language, false));
    expect(screen.getByRole('heading', { name: source.label[language] })).toBeVisible();
    expect(screen.getAllByText(catalog.templates.EU_EXC2_STANDARD_WELD_V1.name[language]).length).toBeGreaterThan(0);
    expect(screen.getByDisplayValue('Eigen notitie — niet vertalen')).toBeVisible();
    expect(screen.getByText('eigen-foto.jpg')).toBeVisible();
    expect(api.read).toHaveBeenCalledTimes(1);
    expect(api.save).not.toHaveBeenCalled();
  }
  expect(api.upload).toHaveBeenCalledExactlyOnceWith('p', 'w', photo);
  await user.click(screen.getByRole('button', { name: t('Tussentijds opslaan') }));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  expect(api.save.mock.calls[0]).toEqual(['p', 'w', {
    expected_revision: 'revision-1', template_id: 'ba046027-c975-49f5-bdb9-4390d16a9d36', remarks: 'Eigen inspectienotitie', notes: 'Eigen inspectienotitie',
    results: [{ ...rawItem, result: 'conform', comment: 'Eigen notitie — niet vertalen', evidence_attachment_ids: ['photo'] }],
  }]);
});


it('renders recorded values for readers without assessment, upload or save controls', async () => {
  api.writable = false;
  const router = createMemoryRouter([{ path: '/projecten/:projectId/lassen/:weldId/inspectie', element: <WeldInspectionDetailPage /> }], { initialEntries: ['/projecten/p/lassen/w/inspectie'] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
  await screen.findByText('Je bekijkt deze inspectie alleen-lezen.');
  expect(screen.queryByRole('button', { name: 'Conform', exact: true })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Tussentijds opslaan' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Foto bij dit controlepunt')).not.toBeInTheDocument();
  expect(screen.getByText('Eigen inspectienotitie')).toBeVisible();
  expect(screen.getByText('2', { selector: 'dd' })).toBeVisible();
});
